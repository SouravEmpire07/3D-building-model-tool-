/** Indian short-form money: 91.5 L, 2.91 Cr. */
export function inr(value: number | string | null | undefined): string {
  const n = Number(value) || 0;
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  return `₹${n.toLocaleString('en-IN')}`;
}

export function sqft(value: number | string | null | undefined): string {
  const n = Number(value) || 0;
  return `${n.toLocaleString('en-IN')} ft²`;
}

export function rate(value: number | string | null | undefined): string {
  return `₹${(Number(value) || 0).toLocaleString('en-IN')}/ft²`;
}
