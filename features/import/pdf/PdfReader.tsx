import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import pdf from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';
import extract from './extractPages.webjs';
import { readerHtml } from './readerHtml';
import type { PdfMessage } from './types';

const TIMEOUT_MS = 60_000;

type Props = {
  /** The file's bytes; mount a new reader (by key) for another file. */
  base64: string;
  onResult: (result: PdfMessage) => void;
};

/** Reads a PDF with pdf.js in an invisible WebView, which has the browser APIs Hermes lacks. */
export default function PdfReader({ base64, onResult }: Props) {
  const html = useMemo(() => readerHtml({ pdf, worker, extract }, base64), [base64]);
  const done = useRef(false);

  const finish = (result: PdfMessage) => {
    if (done.current) return;
    done.current = true;
    onResult(result);
  };

  const latestFinish = useRef(finish);
  latestFinish.current = finish;
  useEffect(() => {
    const timer = setTimeout(() => latestFinish.current({ ok: false, error: 'timeout' }), TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>
      <WebView
        // A real origin: blob: modules do not load from an opaque one. Nothing is requested from it.
        source={{ html, baseUrl: 'https://pdf.invalid/' }}
        originWhitelist={['*']}
        incognito
        onMessage={(event) => finish(JSON.parse(event.nativeEvent.data))}
        onError={(event) => finish({ ok: false, error: event.nativeEvent.description })}
        onRenderProcessGone={() => finish({ ok: false, error: 'renderer gone' })}
      />
    </View>
  );
}
