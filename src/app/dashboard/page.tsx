'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, FileWarning } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { TaxSummary } from '@/components/dashboard/TaxSummary';
import { TransactionTable } from '@/components/dashboard/TransactionTable';
import { AssetBreakdown } from '@/components/dashboard/AssetBreakdown';
import { DisposalLog } from '@/components/dashboard/DisposalLog';
import { ValidationPanel } from '@/components/dashboard/ValidationPanel';
import { TransferMatches } from '@/components/dashboard/TransferMatches';
import { useTaxStore } from '@/store/tax-store';
import { generateTaxReport } from '@/lib/services/report-generator';

export default function DashboardPage() {
  const router = useRouter();
  const { taxSummary, transactions } = useTaxStore();
  const [activeTab, setActiveTab] = useState('overview');

  const handleExportPDF = () => {
    if (taxSummary) {
      generateTaxReport(taxSummary, transactions);
    }
  };

  // Empty state — no data loaded
  if (!taxSummary && transactions.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="mb-4 rounded-full bg-muted p-4">
            <FileWarning className="h-8 w-8 text-muted-foreground" />
          </div>
          <h2 className="text-lg font-semibold">No data yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Import CSV files and run the tax calculation to see your dashboard.
          </p>
          <Button className="mt-6" onClick={() => router.push('/')}>
            Go to Import
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-xl font-semibold">Dashboard</h1>
            <p className="text-sm text-muted-foreground">
              {taxSummary
                ? `Tax year ${taxSummary.year} — ${taxSummary.transactionCount} transactions`
                : 'Overview of your crypto transactions'}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={handleExportPDF} disabled={!taxSummary}>
          <Download className="h-3.5 w-3.5" />
          Export PDF
        </Button>
      </div>

      {/* Tax Summary cards */}
      <TaxSummary />

      {/* Tabbed content */}
      <div className="mt-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="transactions">Transactions</TabsTrigger>
            <TabsTrigger value="disposals">Disposals</TabsTrigger>
            <TabsTrigger value="validation">Validation</TabsTrigger>
            <TabsTrigger value="report">Report</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-4">
            <AssetBreakdown />
          </TabsContent>

          <TabsContent value="transactions" className="mt-4">
            <TransactionTable />
          </TabsContent>

          <TabsContent value="disposals" className="mt-4">
            <DisposalLog />
          </TabsContent>

          <TabsContent value="validation" className="mt-4 space-y-6">
            <ValidationPanel />
            <TransferMatches />
          </TabsContent>

          <TabsContent value="report" className="mt-4">
            <ReportTab onViewAuditTrail={() => setActiveTab('disposals')} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function ReportTab({ onViewAuditTrail }: { onViewAuditTrail: () => void }) {
  const { taxSummary, transactions, selectedYear } = useTaxStore();

  const handleDownloadPDF = () => {
    if (taxSummary) {
      generateTaxReport(taxSummary, transactions);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-card p-6">
        <h3 className="text-lg font-semibold mb-4">
          Skat Report - {selectedYear}
        </h3>

        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg bg-muted/50 p-4">
            <div>
              <p className="text-sm font-medium">Boks 20 - Gevinst ved salg af kryptovaluta</p>
              <p className="text-xs text-muted-foreground">
                Report this amount as income from cryptocurrency gains
              </p>
            </div>
            <p className="font-mono text-lg font-semibold text-emerald-500">
              {(taxSummary?.totalGains ?? 0).toLocaleString('da-DK', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              kr.
            </p>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-muted/50 p-4">
            <div>
              <p className="text-sm font-medium">Boks 58 - Tab ved salg af kryptovaluta</p>
              <p className="text-xs text-muted-foreground">
                Report this amount as losses from cryptocurrency sales
              </p>
            </div>
            <p className="font-mono text-lg font-semibold text-red-500">
              {Math.abs(taxSummary?.totalLosses ?? 0).toLocaleString('da-DK', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              kr.
            </p>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-muted/50 p-4">
            <div>
              <p className="text-sm font-medium">Boks 346 - Finansielle kontrakter (Lagerbeskatning)</p>
              <p className="text-xs text-muted-foreground">
                Financial contracts taxed using mark-to-market principle
              </p>
            </div>
            <p className="font-mono text-lg font-semibold text-blue-500">
              0,00 kr.
            </p>
          </div>

          <div className="flex items-center justify-between rounded-lg border-2 border-dashed p-4">
            <div>
              <p className="text-sm font-medium">Netto resultat</p>
              <p className="text-xs text-muted-foreground">
                Samlet gevinst minus samlet tab
              </p>
            </div>
            <p
              className={`font-mono text-lg font-semibold ${
                (taxSummary?.netResult ?? 0) >= 0
                  ? 'text-emerald-500'
                  : 'text-red-500'
              }`}
            >
              {(taxSummary?.netResult ?? 0).toLocaleString('da-DK', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              kr.
            </p>
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <Button className="gap-1.5" onClick={handleDownloadPDF} disabled={!taxSummary}>
            <Download className="h-4 w-4" />
            Download PDF Report
          </Button>
          <Button variant="outline" onClick={onViewAuditTrail}>
            View Full Audit Trail
          </Button>
        </div>
      </div>
    </div>
  );
}
