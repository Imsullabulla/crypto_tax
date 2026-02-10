'use client';

import { ArrowRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTaxStore } from '@/store/tax-store';

export function TransferMatches() {
  const { transferMatches } = useTaxStore();

  if (transferMatches.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 py-6">
          <CheckCircle2 className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="font-medium">No transfer matches</p>
            <p className="text-sm text-muted-foreground">No withdrawal/deposit pairs were detected for matching.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const getConfidenceColor = (confidence: number): string => {
    if (confidence >= 0.9) return 'text-emerald-500 bg-emerald-500/10';
    if (confidence >= 0.7) return 'text-amber-500 bg-amber-500/10';
    return 'text-red-500 bg-red-500/10';
  };

  const formatTimeDelta = (ms: number): string => {
    const minutes = Math.round(ms / 60_000);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const remainingMins = minutes % 60;
    return `${hours}h ${remainingMins}m`;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h3 className="text-lg font-semibold">Transfer Matches</h3>
        <Badge variant="outline">{transferMatches.length} matched</Badge>
      </div>

      <div className="space-y-3">
        {transferMatches.map((match) => (
          <Card key={match.id}>
            <CardContent className="flex items-center gap-4 py-4">
              {/* Withdrawal side */}
              <div className="flex-1">
                <p className="text-sm font-medium">Withdrawal</p>
                <p className="text-xs text-muted-foreground">{match.withdrawalTxId}</p>
              </div>

              {/* Arrow + info */}
              <div className="flex flex-col items-center gap-1">
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">{formatTimeDelta(match.timeDeltaMs)}</span>
              </div>

              {/* Deposit side */}
              <div className="flex-1">
                <p className="text-sm font-medium">Deposit</p>
                <p className="text-xs text-muted-foreground">{match.depositTxId}</p>
              </div>

              {/* Asset + Amount */}
              <div className="text-right">
                <p className="text-sm font-mono font-medium">{match.amount} {match.asset}</p>
              </div>

              {/* Confidence */}
              <Badge variant="outline" className={getConfidenceColor(match.confidence)}>
                {Math.round(match.confidence * 100)}%
              </Badge>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
