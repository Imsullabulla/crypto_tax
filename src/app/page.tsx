'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Calculator, ArrowRight, Shield, FileSpreadsheet, BarChart3, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/upload/FileUpload';
import { useTaxStore } from '@/store/tax-store';
import { calculateFIFO, generateTaxSummary, validateTransactions, matchTransfers, filterMatchedTransfers } from '@/lib/engine';
import { parseCSV } from '@/lib/parsers';

export default function HomePage() {
  const router = useRouter();
  const { transactions, importedFiles, addTransactions, setTaxSummary, setIsCalculating, selectedYear, isCalculating } = useTaxStore();
  const [loadingSample, setLoadingSample] = useState(false);

  const handleCalculate = async () => {
    setIsCalculating(true);
    await new Promise((r) => setTimeout(r, 100));

    // Step 1: Validate
    const issues = validateTransactions(transactions);
    useTaxStore.getState().setValidationIssues(issues);

    // Step 2: Match transfers
    const matches = matchTransfers(transactions);
    useTaxStore.getState().setTransferMatches(matches);

    // Step 3: Filter matched transfers (collapse withdrawal+deposit into transfer)
    const processedTransactions = filterMatchedTransfers(transactions, matches);

    // Step 4: FIFO calculation (using original engine for backward compat)
    const { disposals, remainingLots, warnings } = calculateFIFO(processedTransactions);
    const summary = generateTaxSummary(disposals, remainingLots, selectedYear, processedTransactions);

    // Merge engine warnings into summary
    summary.warnings = [...summary.warnings, ...warnings];

    setTaxSummary(summary);
    setIsCalculating(false);
    router.push('/dashboard');
  };

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      const response = await fetch('/samples/coinbase-2024.csv');
      const text = await response.text();
      const result = parseCSV(text, 'coinbase-sample-2024.csv');

      if (result.transactions.length > 0) {
        const fileId = 'sample-coinbase-' + Date.now();
        const tagged = result.transactions.map(tx => ({ ...tx, sourceFileId: fileId }));
        const dates = tagged.map(t => t.date.getTime());

        addTransactions(tagged, {
          id: fileId,
          filename: 'coinbase-sample-2024.csv',
          exchange: result.exchange,
          transactionCount: tagged.length,
          importedAt: new Date(),
          dateRange: {
            from: new Date(Math.min(...dates)),
            to: new Date(Math.max(...dates)),
          },
        });

        toast.success('Sample data loaded', {
          description: `${tagged.length} Coinbase transactions for 2024`,
        });
      }
    } catch {
      toast.error('Failed to load sample data');
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      {/* Hero */}
      <div className="mb-12 text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border bg-muted/50 px-4 py-1.5 text-xs text-muted-foreground">
          <Shield className="h-3.5 w-3.5 text-blue-500" />
          SKAT-compliant FIFO calculation
        </div>

        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          DK CryptoSkat
        </h1>
        <p className="mt-3 text-lg text-muted-foreground">
          Calculate your Danish crypto taxes automatically.
          <br />
          FIFO method, Boks 20, 58 &amp; 346 ready.
        </p>
      </div>

      {/* Features */}
      <div className="mb-10 grid grid-cols-3 gap-4">
        {[
          { icon: FileSpreadsheet, title: 'Import CSV', desc: 'Binance, Kraken, Coinbase' },
          { icon: Calculator, title: 'FIFO Engine', desc: 'Automatic lot matching' },
          { icon: BarChart3, title: 'Tax Report', desc: 'Boks 20, 58 & 346' },
        ].map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="flex flex-col items-center rounded-lg border bg-card p-4 text-center"
          >
            <div className="mb-2 rounded-full bg-blue-500/10 p-2.5">
              <Icon className="h-5 w-5 text-blue-500" />
            </div>
            <p className="text-sm font-medium">{title}</p>
            <p className="text-xs text-muted-foreground">{desc}</p>
          </div>
        ))}
      </div>

      {/* Year selector */}
      <div className="mb-6 flex items-center justify-center gap-3">
        <label className="text-sm text-muted-foreground">Tax year:</label>
        <select
          value={selectedYear}
          onChange={(e) => useTaxStore.getState().setSelectedYear(Number(e.target.value))}
          className="rounded-md border bg-background px-3 py-1.5 text-sm"
        >
          {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 1 - i).map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      {/* File Upload */}
      <FileUpload />

      {/* Try sample data */}
      {importedFiles.length === 0 && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground"
            onClick={handleLoadSample}
            disabled={loadingSample}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {loadingSample ? 'Loading...' : 'Try with sample data'}
          </Button>
        </div>
      )}

      {/* Calculate Button */}
      <div className="mt-6 flex justify-center">
        <Button
          size="lg"
          className="gap-2 px-8"
          disabled={importedFiles.length === 0 || isCalculating}
          onClick={handleCalculate}
        >
          {isCalculating ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Calculating...
            </>
          ) : (
            <>
              Calculate Tax
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      </div>

      {importedFiles.length > 0 && (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          {transactions.length} transactions loaded from {importedFiles.length} file(s)
        </p>
      )}

      {importedFiles.length === 0 && (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Upload at least one CSV file to start calculating
        </p>
      )}
    </div>
  );
}
