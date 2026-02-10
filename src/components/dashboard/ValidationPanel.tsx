'use client';

import { AlertTriangle, AlertCircle, Info, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTaxStore } from '@/store/tax-store';

export function ValidationPanel() {
  const { validationIssues } = useTaxStore();

  const errors = validationIssues.filter(i => i.severity === 'error');
  const warnings = validationIssues.filter(i => i.severity === 'warning');
  const infos = validationIssues.filter(i => i.severity === 'info');

  if (validationIssues.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 py-6">
          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
          <div>
            <p className="font-medium">No issues detected</p>
            <p className="text-sm text-muted-foreground">All transactions passed validation checks.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const severityConfig = {
    error: { icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-500/10', border: 'border-red-500/30', label: 'Errors' },
    warning: { icon: AlertTriangle, color: 'text-amber-500', bg: 'bg-amber-500/10', border: 'border-amber-500/30', label: 'Warnings' },
    info: { icon: Info, color: 'text-blue-500', bg: 'bg-blue-500/10', border: 'border-blue-500/30', label: 'Info' },
  };

  return (
    <div className="space-y-4">
      {/* Summary badges */}
      <div className="flex items-center gap-2">
        <h3 className="text-lg font-semibold">Validation Results</h3>
        {errors.length > 0 && <Badge variant="destructive">{errors.length} errors</Badge>}
        {warnings.length > 0 && <Badge variant="outline" className="border-amber-500/50 text-amber-500">{warnings.length} warnings</Badge>}
        {infos.length > 0 && <Badge variant="outline" className="border-blue-500/50 text-blue-500">{infos.length} info</Badge>}
      </div>

      {/* Issue groups */}
      {([errors, warnings, infos] as const).map((group, gi) => {
        if (group.length === 0) return null;
        const severity = (['error', 'warning', 'info'] as const)[gi];
        const config = severityConfig[severity];
        const Icon = config.icon;

        return (
          <Card key={severity} className={config.border}>
            <CardHeader className="pb-2">
              <CardTitle className={`text-sm font-medium flex items-center gap-2 ${config.color}`}>
                <Icon className="h-4 w-4" />
                {config.label} ({group.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {group.map((issue) => (
                <div key={issue.id} className={`rounded-md p-3 ${config.bg}`}>
                  <p className="text-sm">{issue.message}</p>
                  {issue.suggestion && (
                    <p className="mt-1 text-xs text-muted-foreground">{issue.suggestion}</p>
                  )}
                  {issue.transactionIds.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Affected: {issue.transactionIds.join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
