/** Days after the end date in which a member counts as "not paid"; later they are "expired". */
export const LATE_DAYS = 30

/** Plan ended recently and was not renewed: the fee is late, the member has not left. */
export const isUnpaid = (m: { status: string; days_left: number | null }) =>
  m.status === 'expired' && m.days_left !== null && m.days_left < 0 && m.days_left >= -LATE_DAYS

/** The day the member promised to pay, as long as something is still owed. */
export function payPromise(
  m: { status: string; dues: number; pay_by: string | null },
  today: string,
): { date: string; missed: boolean } | null {
  if (!m.pay_by || (m.status !== 'expired' && m.dues <= 0)) return null
  return { date: m.pay_by, missed: m.pay_by < today }
}
