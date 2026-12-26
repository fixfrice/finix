const PROTOCOL_VERSION = 1;
const TIMEOUT_MS = 60_000;

const SCRIPT_ERRORS = ['bad-key', 'key-not-set', 'version', 'bad-request', 'busy', 'internal'] as const;
export type SheetsErrorCode = (typeof SCRIPT_ERRORS)[number] | 'network' | 'timeout' | 'server' | 'no-access';

const TEMPORARY: ReadonlySet<SheetsErrorCode> = new Set(['network', 'timeout', 'server', 'busy', 'internal']);

export class SheetsError extends Error {
  constructor(readonly code: SheetsErrorCode) {
    super(`Google Sheets: ${code}`);
    this.name = 'SheetsError';
  }
  /** Worth retrying on its own; the rest need the user to fix the setup. */
  get temporary(): boolean {
    return TEMPORARY.has(this.code);
  }
}

/** Only Google's own deployed-script links: the data must not go anywhere else because of a typo. */
export function isWebAppUrl(url: string): boolean {
  return /^https:\/\/script\.google\.com\/(?:[\w.-]+\/)*s\/[\w-]+\/exec$/.test(url);
}

/**
 * Sends one request to the user's Apps Script. text/plain keeps it a "simple" request, so a browser
 * sends no CORS preflight, which Apps Script cannot answer. The script cannot set an HTTP status, so
 * its own errors come in the body; HTML instead of JSON is Google's sign-in or error page.
 */
export async function postToSheet(
  fetchFn: typeof fetch,
  { url, secret }: { url: string; secret: string },
  request: { action: 'ping' } | { action: 'sync'; sheets: unknown[] }
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  let text: string;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ v: PROTOCOL_VERSION, key: secret, ...request }),
      signal: controller.signal,
    });
    text = await response.text();
  } catch {
    throw new SheetsError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }

  if (response.status >= 500 || response.status === 429) throw new SheetsError('server');
  const body = parse(text);
  if (!response.ok || !body) throw new SheetsError('no-access');
  if (body.ok !== true) throw new SheetsError(SCRIPT_ERRORS.find((code) => code === body.error) ?? 'internal');
}

function parse(text: string): { ok?: unknown; error?: unknown } | null {
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}
