/**
 * "Today" for business dates (leases, contract expiry). The platform's companies are in India, so a day is the
 * calendar day in Asia/Kolkata — not UTC, which is still yesterday until 05:30 IST. The database uses the same
 * zone (private.office_today()).
 */
export const BUSINESS_TIME_ZONE = 'Asia/Kolkata';

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** YYYY-MM-DD in the business time zone. */
export function businessToday(now: Date = new Date()): string {
  return fmt.format(now);
}
