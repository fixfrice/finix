import { isWebAppUrl, postToSheet, SheetsError } from '../client';

const target = { url: 'https://script.google.com/macros/s/AKfy-c_b/exec', secret: 'key' };
const answer = (body: string, status = 200) => jest.fn(async () => new Response(body, { status }));
const codeOf = (fetchFn: typeof fetch) =>
  postToSheet(fetchFn, target, { action: 'ping' }).then(
    () => 'ok',
    (e: SheetsError) => `${e.code}${e.temporary ? ' (temporary)' : ''}`
  );

describe('postToSheet', () => {
  it('posts the key and the data as text/plain, so browsers skip the CORS preflight', async () => {
    const fetchFn = answer('{"ok":true}');
    await postToSheet(fetchFn, target, { action: 'sync', sheets: [] });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(target.url);
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
    expect(JSON.parse(init.body as string)).toEqual({ v: 1, key: 'key', action: 'sync', sheets: [] });
  });

  it.each([
    ['{"ok":false,"error":"bad-key"}', 200, 'bad-key'],
    ['{"ok":false,"error":"busy"}', 200, 'busy (temporary)'],
    ['{"ok":false,"error":"something new"}', 200, 'internal (temporary)'],
    ['<html>Sign in</html>', 200, 'no-access'],
    ['null', 200, 'no-access'],
    ['<html></html>', 404, 'no-access'],
    ['<html></html>', 503, 'server (temporary)'],
    ['', 429, 'server (temporary)'],
  ])('reads %s with status %i as %s', async (body, status, expected) => {
    expect(await codeOf(answer(body, status))).toBe(expected);
  });

  it('tells no network from a timeout', async () => {
    expect(await codeOf(async () => Promise.reject(new TypeError('Network request failed')))).toBe('network (temporary)');

    jest.useFakeTimers();
    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('Aborted'))));
    const result = codeOf(hanging);
    jest.advanceTimersByTime(60_000);
    jest.useRealTimers();
    expect(await result).toBe('timeout (temporary)');
  });
});

describe('isWebAppUrl', () => {
  it.each([
    'https://script.google.com/macros/s/AKfy-c_b/exec',
    'https://script.google.com/a/macros/example.com/s/AKfycb/exec',
  ])('accepts %s', (url) => expect(isWebAppUrl(url)).toBe(true));

  it.each([
    '',
    'http://script.google.com/macros/s/a/exec',
    'https://script.google.com/macros/s/a/dev',
    'https://script.google.com.evil.com/macros/s/a/exec',
    'https://docs.google.com/spreadsheets/d/a/edit',
  ])('rejects "%s"', (url) => expect(isWebAppUrl(url)).toBe(false));
});
