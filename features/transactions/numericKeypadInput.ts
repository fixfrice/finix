export const BACKSPACE = '⌫';
export const DECIMAL_SEPARATOR = ',';

/**
 * Pure reducer for the numeric keypad: given the current amount-text and a pressed key,
 * returns the new amount-text. Enforces a single decimal separator and at most 2 digits after
 * it, and avoids a leading "0" turning into "03"-style input when a new digit is typed.
 */
export function appendKeypadInput(current: string, key: string): string {
  if (key === BACKSPACE) {
    return current.slice(0, -1);
  }

  if (key === DECIMAL_SEPARATOR) {
    if (current.includes(DECIMAL_SEPARATOR)) return current;
    return current === '' ? `0${DECIMAL_SEPARATOR}` : current + DECIMAL_SEPARATOR;
  }

  // key is a digit
  const commaIndex = current.indexOf(DECIMAL_SEPARATOR);
  if (commaIndex !== -1 && current.length - commaIndex > 2) {
    return current; // already has 2 decimal digits
  }
  if (current === '0') {
    return key;
  }
  return current + key;
}

/** "12500,5" → "12 500,5", with non-breaking spaces. */
export function groupDigits(text: string): string {
  const [whole, ...fraction] = text.split(DECIMAL_SEPARATOR);
  return [whole.replace(/\B(?=(\d{3})+$)/g, '\u00a0'), ...fraction].join(DECIMAL_SEPARATOR);
}
