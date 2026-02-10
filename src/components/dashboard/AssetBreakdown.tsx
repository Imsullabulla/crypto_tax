'use client';

import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTaxStore } from '@/store/tax-store';
import { formatDKK } from '@/lib/format';

const CHART_COLORS = [
  '#3B82F6', // blue
  '#10B981', // emerald
  '#F59E0B', // amber
  '#8B5CF6', // violet
  '#EF4444', // red
  '#EC4899', // pink
  '#06B6D4', // cyan
  '#F97316', // orange
];

interface AssetData {
  asset: string;
  totalValue: number;
  gainLoss: number;
  txCount: number;
}

export function AssetBreakdown() {
  const { transactions, taxSummary } = useTaxStore();

  const assetData = useMemo(() => {
    const map = new Map<string, AssetData>();

    for (const tx of transactions) {
      const existing = map.get(tx.asset) ?? {
        asset: tx.asset,
        totalValue: 0,
        gainLoss: 0,
        txCount: 0,
      };
      existing.totalValue += tx.totalDKK;
      existing.txCount += 1;
      map.set(tx.asset, existing);
    }

    // Overlay disposal gain/loss if summary available
    if (taxSummary) {
      for (const d of taxSummary.disposals) {
        const existing = map.get(d.asset);
        if (existing) {
          existing.gainLoss += d.gainLossDKK;
        }
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.totalValue - a.totalValue
    );
  }, [transactions, taxSummary]);

  if (assetData.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-sm text-muted-foreground">
          No asset data yet. Import transactions to see your portfolio breakdown.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Bar chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">
            Volume by Asset (DKK)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={assetData} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis
                  dataKey="asset"
                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                  axisLine={{ stroke: 'hsl(var(--border))' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  axisLine={{ stroke: 'hsl(var(--border))' }}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--popover))',
                    borderColor: 'hsl(var(--border))',
                    borderRadius: '8px',
                    color: 'hsl(var(--popover-foreground))',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [formatDKK(value as number), 'Volume']}
                />
                <Bar dataKey="totalValue" radius={[4, 4, 0, 0]}>
                  {assetData.map((_, index) => (
                    <Cell
                      key={index}
                      fill={CHART_COLORS[index % CHART_COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Asset list */}
      <div className="grid gap-3 sm:grid-cols-2">
        {assetData.map((asset, i) => (
          <Card key={asset.asset} className="py-3">
            <CardContent className="flex items-center justify-between px-4 py-0">
              <div className="flex items-center gap-3">
                <div
                  className="h-3 w-3 rounded-full"
                  style={{
                    backgroundColor: CHART_COLORS[i % CHART_COLORS.length],
                  }}
                />
                <div>
                  <p className="text-sm font-medium">{asset.asset}</p>
                  <p className="text-xs text-muted-foreground">
                    {asset.txCount} transactions
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="font-mono text-sm">{formatDKK(asset.totalValue)}</p>
                <Badge
                  variant="outline"
                  className={`text-xs font-mono ${
                    asset.gainLoss >= 0
                      ? 'text-emerald-400 border-emerald-500/30'
                      : 'text-red-400 border-red-500/30'
                  }`}
                >
                  {asset.gainLoss >= 0 ? '+' : ''}
                  {formatDKK(asset.gainLoss)}
                </Badge>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
