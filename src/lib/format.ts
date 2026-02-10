/** Format a number in Danish locale: 1.234,56 kr. */
export function formatDKK(value: number): string {
  return (
    value.toLocaleString('da-DK', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' kr.'
  );
}

/** Format a number in Danish locale without currency suffix */
export function formatNumber(value: number, decimals = 2): string {
  return value.toLocaleString('da-DK', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Format a date in Danish locale: dd.mm.yyyy */
export function formatDate(date: Date): string {
  return date.toLocaleDateString('da-DK', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** Format a date with time */
export function formatDateTime(date: Date): string {
  return date.toLocaleDateString('da-DK', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
