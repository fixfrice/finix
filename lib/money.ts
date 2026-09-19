// All amounts are stored as integer minor units in the database. This is the one place
// minor-units<->major-units conversion happens — every screen imports from here, never
// inline math. Currency: KZT (₸).

export function formatMoney(
  minorUnits: number,
  opts?: { signDisplay?: 'auto' | 'always' | 'never' }
): string {
  return new Intl.NumberFormat('ru-KZ', {
    style: 'currency',
    currency: 'KZT',
    signDisplay: opts?.signDisplay ?? 'auto',
  }).format(minorUnits / 100);
}

/**
 * Parses a user-entered amount into integer minor units. Accepts Russian-locale input:
 * comma as the decimal separator ("1500,50"), spaces as thousands separators ("1 500,50"),
 * and plain period-decimal or integer strings too. Throws on anything that doesn't parse to
 * a finite number -- callers should catch this at the form-validation layer, not swallow it.
 */
export function toMinorUnits(input: string): number {
  const normalized = input.trim().replace(/\s/g, '').replace(',', '.');
  const majorUnits = Number.parseFloat(normalized);
  if (!Number.isFinite(majorUnits)) {
    throw new Error(`Invalid amount: "${input}"`);
  }
  return Math.round(majorUnits * 100);
}

export function toMajorUnits(minorUnits: number): number {
  return minorUnits / 100;
}
