export function dateRanges(date) {
  const monthStart = date.slice(0, 7) + '-01';
  const lastDay = new Date(monthStart + 'T00:00:00Z');
  lastDay.setUTCDate(0);
  const last = lastDay.toISOString().slice(0, 10);
  return { daily: [date, date], monthToDate: [monthStart, date], previousMonth: [last.slice(0, 7) + '-01', last] };
}

export function readingStats(values, rounded = false) {
  if (!values.length) return { count: 0, highest: null, lowest: null, average: null };
  const total = values.reduce((sum, value) => sum + value, 0);
  return { count: values.length, highest: Math.max(...values), lowest: Math.min(...values),
    average: rounded ? Math.round(total * 10 / values.length) / 10 : total / values.length };
}
