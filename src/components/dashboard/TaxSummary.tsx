'use client';

import {
  TrendingUp,
  TrendingDown,
  Scale,
  FileText,
  AlertTriangle,
  ChevronDown,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Gift,
} from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { useTaxStore } from '@/store/tax-store';
import { formatDKK } from '@/lib/format';

const availableYears = [2024, 2023, 2022, 2021];

export function TaxSummary() {
  const { taxSummary, selectedYear, setSelectedYear } = useTaxStore();

  const gains = taxSummary?.totalGains ?? 0;
  const losses = taxSummary?.totalLosses ?? 0;
  const net = taxSummary?.netResult ?? 0;
  const warnings = taxSummary?.warnings ?? [];

  const healthStatus =
    warnings.some((w) => w.severity === 'error')
      ? 'error'
      : net < 0
        ? 'warning'
        : 'healthy';

  const healthConfig = {
    healthy: {
      icon: ShieldCheck,
      label: 'Good',
      color: 'text-emerald-500',
      bg: 'bg-emerald-500/10',
    },
    warning: {
      icon: ShieldAlert,
      label: 'Attention',
      color: 'text-amber-500',
      bg: 'bg-amber-500/10',
    },
    error: {
      icon: ShieldX,
      label: 'Issues',
      color: 'text-red-500',
      bg: 'bg-red-500/10',
    },
  };

  const health = healthConfig[healthStatus];
  const HealthIcon = health.icon;

  return (
    <div className="space-y-4">
      {/* Header row with year selector and health badge */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">Tax Overview</h2>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5">
                {selectedYear}
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {availableYears.map((year) => (
                <DropdownMenuItem
                  key={year}
                  onClick={() => setSelectedYear(year)}
                >
                  {year}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <Badge variant="outline" className={`gap-1.5 ${health.bg} ${health.color} border-transparent`}>
          <HealthIcon className="h-3.5 w-3.5" />
          Tax Health: {health.label}
        </Badge>
      </div>

      {/* Summary cards - Row 1 */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Total Gains */}
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
              Total Gains
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold font-mono text-emerald-500">
              {formatDKK(gains)}
            </p>
          </CardContent>
        </Card>

        {/* Total Losses */}
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <TrendingDown className="h-3.5 w-3.5 text-red-500" />
              Total Losses
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold font-mono text-red-500">
              {formatDKK(losses)}
            </p>
          </CardContent>
        </Card>

        {/* Net Result */}
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5" />
              Net Result
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p
              className={`text-xl font-semibold font-mono ${
                net >= 0 ? 'text-emerald-500' : 'text-red-500'
              }`}
            >
              {formatDKK(net)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tax box cards - Row 2 */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Box 20 */}
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-emerald-500" />
              Boks 20
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold font-mono">
              {formatDKK(gains)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Gevinst ved salg af kryptovaluta
            </p>
          </CardContent>
        </Card>

        {/* Box 58 */}
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-red-500" />
              Boks 58
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold font-mono">
              {formatDKK(Math.abs(losses))}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tab ved salg af kryptovaluta
            </p>
          </CardContent>
        </Card>

        {/* Box 346 */}
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-blue-500" />
              Boks 346
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold font-mono">
              {formatDKK(0)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Finansielle kontrakter (Lagerbeskatning)
            </p>
          </CardContent>
        </Card>

        {/* Airdrop/Staking Income */}
        {(taxSummary?.incomeFromAirdrops ?? 0) > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                <Gift className="h-3.5 w-3.5 text-purple-500" />
                Airdrop/Staking Income
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xl font-semibold font-mono text-purple-500">
                {formatDKK(taxSummary?.incomeFromAirdrops ?? 0)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Skattepligtig indkomst (§4)</p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Warnings */}
      {warnings.length > 0 && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardContent className="flex items-start gap-3 py-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-500 shrink-0" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-amber-500">
                {warnings.length} warning{warnings.length > 1 ? 's' : ''} found
              </p>
              {warnings.slice(0, 3).map((w, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  {w.message}
                </p>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
