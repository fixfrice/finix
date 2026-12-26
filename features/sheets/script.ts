export const MIN_KEY_LENGTH = 16; // Code.gs refuses anything shorter, its placeholder included

/** Code.gs with the user's key in place of the placeholder, ready to paste into Apps Script. */
export function scriptWithKey(source: string, key: string): string {
  return source.replace(/^const KEY = .*$/m, () => `const KEY = ${JSON.stringify(key)};`);
}
