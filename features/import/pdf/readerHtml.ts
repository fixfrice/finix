/** A JS string literal that is safe inside <script>. */
const literal = (text: string) => JSON.stringify(text).replace(/</g, '\\u003c');

/**
 * A page that reads one PDF and posts a PdfMessage. The policy leaves it no network at all, so the
 * statement cannot leave the phone; pdf.js finds its worker on globalThis and runs in the page.
 */
export function readerHtml(sources: { pdf: string; worker: string; extract: string }, base64: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:">
</head>
<body>
<script>
${sources.extract}
</script>
<script>
(async () => {
  const post = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
  const load = (source) => import(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
  try {
    globalThis.pdfjsWorker = await load(${literal(sources.worker)});
    const pdfjs = await load(${literal(sources.pdf)});
    const data = Uint8Array.from(atob(${literal(base64)}), (c) => c.charCodeAt(0));
    post({ ok: true, pages: await extractPages(pdfjs, data) });
  } catch (e) {
    post({ ok: false, error: String(e) });
  }
})();
</script>
</body>
</html>`;
}
