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
 * Parses a user-entered amount into integer minor units without float: an optional minus, digits
 * (thousands may be grouped by spaces: "1 500"), then optionally one separator (comma or period)
 * and one or two digits. Anything else -- "15abc", "1e3", "1.000,50", "19,995" -- throws instead
 * of being read as something else; callers catch this at the form-validation layer.
 */
export function toMinorUnits(input: string): number {
  const match = /^(-)?(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) throw new Error(`Invalid amount: "${input}"`);
  const [, minus, whole, fraction = ''] = match;
  const minor = Number(whole.replace(/\D/g, '')) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(minor)) throw new Error(`Invalid amount: "${input}"`);
  return minus && minor ? -minor : minor;
}

/** Basis points as a percentage for display: 1550 → "15,5 %". */
export function formatRate(bps: number): string {
  return new Intl.NumberFormat('ru-KZ', { style: 'percent', maximumFractionDigits: 2 }).format(bps / 10_000);
}

/**
 * Parses a user-entered percentage into integer basis points ("15,5" → 1550) without float:
 * digits, then optionally one separator (comma or period) and one or two digits. Anything else
 * -- "15abc", "1e3", "-5", "15,555" -- throws instead of being read as something else.
 */
export function toBasisPoints(input: string): number {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) throw new Error(`Invalid rate: "${input}"`);
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function toMajorUnits(minorUnits: number): number {
  return minorUnits / 100;
}
