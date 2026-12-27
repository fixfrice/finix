/** Coordinates are PDF points from the page's bottom left; a text's y is its baseline. */
export type PdfText = { str: string; x: number; y: number };
export type PdfImage = { x: number; y: number; width: number; height: number };
export type PdfPage = { page: number; items: PdfText[]; images: PdfImage[] };

export type PdfMessage = { ok: true; pages: PdfPage[] } | { ok: false; error: string };
