'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { useTaxStore } from '@/store/tax-store';
import { formatDKK, formatNumber, formatDate } from '@/lib/format';
import type { DisposalResult } from '@/lib/types';

// Mock disposal data for UI preview
const mockDisposals: DisposalResult[] = [
  {
    id: 'd1',
    date: new Date(2024, 2, 15),
    asset: 'BTC',
    amountSold: 0.5,
    proceedsDKK: 175000,
    costBasisDKK: 120000,
    gainLossDKK: 55000,
    fee: 87.5,
    transactionId: 't1',
    lotMatches: [
      {
        lotId: 'lot1',
        lotDate: new Date(2023, 5, 10),
        amountUsed: 0.3,
        costPerUnit: 200000,
        costBasisUsed: 60000,
      },
      {
        lotId: 'lot2',
        lotDate: new Date(2023, 9, 22),
        amountUsed: 0.2,
        costPerUnit: 300000,
        costBasisUsed: 60000,
      },
    ],
  },
  {
    id: 'd2',
    date: new Date(2024, 5, 1),
    asset: 'ETH',
    amountSold: 2.0,
    proceedsDKK: 45000,
    costBasisDKK: 50000,
    gainLossDKK: -5000,
    fee: 22.5,
    transactionId: 't2',
    lotMatches: [
      {
        lotId: 'lot3',
        lotDate: new Date(2023, 1, 14),
        amountUsed: 2.0,
        costPerUnit: 25000,
        costBasisUsed: 50000,
      },
    ],
  },
  {
    id: 'd3',
    date: new Date(2024, 8, 20),
    asset: 'SOL',
    amountSold: 50,
    proceedsDKK: 62500,
    costBasisDKK: 35000,
    gainLossDKK: 27500,
    fee: 31.25,
    transactionId: 't3',
    lotMatches: [
      {
        lotId: 'lot4',
        lotDate: new Date(2024, 0, 5),
        amountUsed: 30,
        costPerUnit: 600,
        costBasisUsed: 18000,
      },
      {
        lotId: 'lot5',
        lotDate: new Date(2024, 3, 12),
        amountUsed: 20,
        costPerUnit: 850,
        costBasisUsed: 17000,
      },
    ],
  },
];

export function DisposalLog() {
  const { taxSummary } = useTaxStore();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const disposals = taxSummary?.disposals ?? mockDisposals;

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  if (disposals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-sm text-muted-foreground">
          No disposals calculated yet. Run the tax calculation to see your
          disposal log.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Each disposal shows the FIFO lot matching used to calculate your
        gain or loss. Click a row to expand details.
      </p>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead>Date</TableHead>
              <TableHead>Asset</TableHead>
              <TableHead className="text-right">Amount Sold</TableHead>
              <TableHead className="text-right">Proceeds</TableHead>
              <TableHead className="text-right">Cost Basis</TableHead>
              <TableHead className="text-right">Gain/Loss</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {disposals.map((disposal) => {
              const isExpanded = expandedIds.has(disposal.id);
              return (
                <DisposalRow
                  key={disposal.id}
                  disposal={disposal}
                  isExpanded={isExpanded}
                  onToggle={() => toggleExpanded(disposal.id)}
                />
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function DisposalRow({
  disposal,
  isExpanded,
  onToggle,
}: {
  disposal: DisposalResult;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <TableRow
        className="cursor-pointer"
        onClick={onToggle}
      >
        <TableCell>
          <ChevronRight
            className={`h-4 w-4 text-muted-foreground transition-transform ${
              isExpanded ? 'rotate-90' : ''
            }`}
          />
        </TableCell>
        <TableCell className="font-mono text-xs">
          {formatDate(new Date(disposal.date))}
        </TableCell>
        <TableCell className="font-medium">{disposal.asset}</TableCell>
        <TableCell className="text-right font-mono text-sm">
          {formatNumber(disposal.amountSold, 6)}
        </TableCell>
        <TableCell className="text-right font-mono text-sm">
          {formatDKK(disposal.proceedsDKK)}
        </TableCell>
        <TableCell className="text-right font-mono text-sm">
          {formatDKK(disposal.costBasisDKK)}
        </TableCell>
        <TableCell className="text-right">
          <Badge
            variant="outline"
            className={`font-mono ${
              disposal.gainLossDKK >= 0
                ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                : 'text-red-400 border-red-500/30 bg-red-500/10'
            }`}
          >
            {disposal.gainLossDKK >= 0 ? '+' : ''}
            {formatDKK(disposal.gainLossDKK)}
          </Badge>
        </TableCell>
      </TableRow>

      {/* Expanded lot details */}
      {isExpanded && (
        <TableRow className="bg-muted/30 hover:bg-muted/30">
          <TableCell colSpan={7} className="p-0">
            <div className="px-8 py-3">
              <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                FIFO Lot Matches
              </p>
              <div className="rounded-md border bg-background">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Lot Date</TableHead>
                      <TableHead className="text-xs text-right">Amount Used</TableHead>
                      <TableHead className="text-xs text-right">Cost/Unit</TableHead>
                      <TableHead className="text-xs text-right">Cost Basis</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {disposal.lotMatches.map((lot) => (
                      <TableRow key={lot.lotId}>
                        <TableCell className="font-mono text-xs">
                          {formatDate(new Date(lot.lotDate))}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {formatNumber(lot.amountUsed, 6)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {formatDKK(lot.costPerUnit)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {formatDKK(lot.costBasisUsed)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
