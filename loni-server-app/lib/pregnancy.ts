/**
 * "Week 20" from the pregnancy week the backend sends. It arrives as text such as "20 weeks"
 * (user_enrichment), so printing it after "Week" read "Week 20 weeks". Null when there is no number.
 */
export function weekLabel(pregnancyWeek?: string | number | null): string | null {
  const n = String(pregnancyWeek ?? '').replace(/[^0-9]/g, '');
  return n ? `Week ${Number(n)}` : null;
}
