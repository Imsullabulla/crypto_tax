'use client';

import { useState, useMemo } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useTaxStore } from '@/store/tax-store';
import { formatDKK, formatNumber, formatDate } from '@/lib/format';
import type { Transaction, TransactionType } from '@/lib/types';

const typeColors: Record<TransactionType, string> = {
  buy: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  sell: 'bg-red-500/15 text-red-400 border-red-500/30',
  transfer: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  deposit: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
  withdrawal: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
  fee: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  airdrop: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  staking: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
};

type SortKey = 'date' | 'type' | 'asset' | 'amount' | 'pricePerUnit' | 'totalDKK' | 'fee' | 'exchange';
type SortDir = 'asc' | 'desc';

export function TransactionTable() {
  const { transactions } = useTaxStore();
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    let result = transactions;

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (t) =>
          t.asset.toLowerCase().includes(q) ||
          t.type.toLowerCase().includes(q) ||
          t.exchange.toLowerCase().includes(q)
      );
    }

    result = [...result].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'date':
          cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
          break;
        case 'type':
          cmp = a.type.localeCompare(b.type);
          break;
        case 'asset':
          cmp = a.asset.localeCompare(b.asset);
          break;
        case 'amount':
          cmp = a.amount - b.amount;
          break;
        case 'pricePerUnit':
          cmp = a.pricePerUnit - b.pricePerUnit;
          break;
        case 'totalDKK':
          cmp = a.totalDKK - b.totalDKK;
          break;
        case 'fee':
          cmp = a.fee - b.fee;
          break;
        case 'exchange':
          cmp = a.exchange.localeCompare(b.exchange);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return result;
  }, [transactions, search, sortKey, sortDir]);

  const SortButton = ({ column, label }: { column: SortKey; label: string }) => (
    <Button
      variant="ghost"
      size="xs"
      className="gap-1 -ml-2 text-xs font-medium"
      onClick={() => handleSort(column)}
    >
      {label}
      <ArrowUpDown className="h-3 w-3" />
    </Button>
  );

  if (transactions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-sm text-muted-foreground">
          No transactions yet. Import CSV files to see your transactions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Filter by asset, type, or exchange..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Table */}
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead><SortButton column="date" label="Date" /></TableHead>
              <TableHead><SortButton column="type" label="Type" /></TableHead>
              <TableHead><SortButton column="asset" label="Asset" /></TableHead>
              <TableHead className="text-right"><SortButton column="amount" label="Amount" /></TableHead>
              <TableHead className="text-right"><SortButton column="pricePerUnit" label="Price (DKK)" /></TableHead>
              <TableHead className="text-right"><SortButton column="totalDKK" label="Total (DKK)" /></TableHead>
              <TableHead className="text-right"><SortButton column="fee" label="Fee" /></TableHead>
              <TableHead><SortButton column="exchange" label="Exchange" /></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredAndSorted.map((tx) => (
              <TableRow key={tx.id}>
                <TableCell className="font-mono text-xs">
                  {formatDate(new Date(tx.date))}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={typeColors[tx.type]}>
                    {tx.type}
                  </Badge>
                </TableCell>
                <TableCell className="font-medium">{tx.asset}</TableCell>
                <TableCell className="text-right font-mono text-sm">
                  {formatNumber(tx.amount, 6)}
                </TableCell>
                <TableCell className="text-right font-mono text-sm">
                  {formatDKK(tx.pricePerUnit)}
                </TableCell>
                <TableCell className="text-right font-mono text-sm">
                  {formatDKK(tx.totalDKK)}
                </TableCell>
                <TableCell className="text-right font-mono text-sm">
                  {formatDKK(tx.fee)}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary" className="capitalize text-xs">
                    {tx.exchange}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        Showing {filteredAndSorted.length} of {transactions.length} transactions
      </p>
    </div>
  );
}
