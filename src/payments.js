// A payment or a refund as the Money screen records it: the error to answer with, or null when it is good.
export const PAYMENT_TYPES = ['payment', 'refund'];

export const paymentAmount = (x) => {
  const n = typeof x === 'number' ? x : (typeof x === 'string' && x.trim() ? Number(x) : NaN);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// What a record adds to a total: a payment counts up, a refund counts down (a refund is saved with an amount above 0).
export const signedAmount = (f) => {
  const n = Number((f || {}).amount);
  if (!Number.isFinite(n)) return 0;
  return f.type === 'refund' ? -Math.abs(n) : n;
};

export function paymentError(b) {
  if (paymentAmount(b.amount) === null) return 'The amount must be a number above 0';
  if (typeof b.method !== 'string' || !b.method.trim()) return 'Say how it was paid';
  if (b.type !== undefined && !PAYMENT_TYPES.includes(b.type)) return 'The type must be payment or refund';
  if (b.transaction_date && !(/^\d{4}-\d\d-\d\d/.test(b.transaction_date) && Date.parse(b.transaction_date))) return 'The date and time are not a valid date';
  return null;
}
