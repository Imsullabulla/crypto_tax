'use client';

import { useCallback, useState } from 'react';
import { Upload, FileText, X, CheckCircle, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent } from '@/components/ui/card';
import { useTaxStore } from '@/store/tax-store';
import { formatDateTime } from '@/lib/format';
import { parseCSV } from '@/lib/parsers';
import type { Exchange, ImportedFile } from '@/lib/types';

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

const exchangeColors: Record<Exchange, string> = {
  binance: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30',
  kraken: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  coinbase: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  manual: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
};

export function FileUpload() {
  const { importedFiles, addTransactions, removeFile } = useTaxStore();
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const processFile = useCallback(
    async (file: File) => {
      if (!file.name.endsWith('.csv')) {
        toast.error('Invalid file type', {
          description: 'Please upload a .csv file.',
        });
        return;
      }

      setUploadProgress(10);

      try {
        const text = await file.text();
        setUploadProgress(40);

        const result = parseCSV(text, file.name);
        setUploadProgress(70);

        if (result.transactions.length === 0 && result.warnings.some(w => w.severity === 'error')) {
          toast.error('Failed to parse file', {
            description: result.warnings[0]?.message ?? 'Unknown format.',
          });
          return;
        }

        const fileId = generateId();
        const dates = result.transactions.map(t => t.date.getTime()).filter(t => !isNaN(t));
        const importedFile: ImportedFile = {
          id: fileId,
          filename: file.name,
          exchange: result.exchange,
          transactionCount: result.transactions.length,
          importedAt: new Date(),
          dateRange: {
            from: dates.length > 0 ? new Date(Math.min(...dates)) : new Date(),
            to: dates.length > 0 ? new Date(Math.max(...dates)) : new Date(),
          },
        };

        // Tag all transactions with source file ID
        const taggedTransactions = result.transactions.map(tx => ({
          ...tx,
          sourceFileId: fileId,
        }));

        setUploadProgress(100);

        addTransactions(taggedTransactions, importedFile);

        // Show warnings if any
        for (const w of result.warnings.filter(w => w.severity === 'warning').slice(0, 3)) {
          toast.warning(w.message);
        }

        toast.success(`Imported ${file.name}`, {
          description: `${result.transactions.length} transactions from ${result.exchange} (${result.rowsSkipped} rows skipped).`,
        });
      } catch {
        toast.error('Failed to parse file', {
          description: `Could not read ${file.name}. Please check the format.`,
        });
      } finally {
        setTimeout(() => setUploadProgress(null), 500);
      }
    },
    [addTransactions]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const files = Array.from(e.dataTransfer.files);
      files.forEach(processFile);
    },
    [processFile]
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      files.forEach(processFile);
      e.target.value = '';
    },
    [processFile]
  );

  return (
    <div className="space-y-4">
      {/* Drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`
          relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed
          px-6 py-12 transition-all duration-200 cursor-pointer
          ${
            isDragging
              ? 'border-blue-500 bg-blue-500/5'
              : 'border-border hover:border-blue-500/50 hover:bg-muted/50'
          }
        `}
        onClick={() => document.getElementById('file-input')?.click()}
      >
        <input
          id="file-input"
          type="file"
          accept=".csv"
          multiple
          onChange={handleFileSelect}
          className="hidden"
        />

        <div
          className={`mb-4 rounded-full p-4 transition-colors ${
            isDragging ? 'bg-blue-500/10' : 'bg-muted'
          }`}
        >
          <Upload
            className={`h-8 w-8 ${
              isDragging ? 'text-blue-500' : 'text-muted-foreground'
            }`}
          />
        </div>

        <p className="text-sm font-medium">
          {isDragging ? 'Drop files here' : 'Drag & drop CSV files here'}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Supports Binance, Kraken, and Coinbase export files
        </p>

        {uploadProgress !== null && (
          <div className="mt-4 w-full max-w-xs">
            <Progress value={uploadProgress} className="h-1.5" />
          </div>
        )}
      </div>

      {/* Imported files list */}
      {importedFiles.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">
            Imported files
          </p>
          {importedFiles.map((file) => (
            <Card key={file.id} className="py-3">
              <CardContent className="flex items-center justify-between px-4 py-0">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-muted p-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{file.filename}</p>
                      <Badge
                        variant="outline"
                        className={exchangeColors[file.exchange]}
                      >
                        {file.exchange}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {file.transactionCount} transactions &middot;{' '}
                      {formatDateTime(file.importedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-4 w-4 text-emerald-500" />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFile(file.id);
                      toast.info(`Removed ${file.filename}`);
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {importedFiles.length === 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/50 p-3">
          <AlertCircle className="h-4 w-4 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            No files imported yet. Upload your exchange CSV exports to get
            started.
          </p>
        </div>
      )}
    </div>
  );
}
