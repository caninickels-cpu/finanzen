/** Beleg (PDF, Foto, E-Rechnung) im Browser auslesen – nichts verlässt das Gerät. */
import { belegAusText, type BelegVorschlag } from './belegtext';
import { liesXml, xmlAusPdf, type GeleseneRechnung } from './lesen';

export interface Erkannt extends BelegVorschlag { quelle: 'E-Rechnung' | 'PDF-Text' | 'Texterkennung' }

const cent = (s?: string) => (s && !isNaN(Number(s)) ? Math.round(Number(s) * 100) : undefined);

function ausERechnung(r: GeleseneRechnung): Erkannt {
  const saetze = r.steuern.map((s) => Number(s.satz)).filter((x) => !isNaN(x));
  const satz = saetze.length ? Math.max(...saetze) : undefined;
  const erste = r.positionen[0]?.name;
  return {
    quelle: 'E-Rechnung',
    beschreibung: [r.verkaeufer.name, r.positionen.length === 1 && erste ? erste : ''].filter(Boolean).join(' – ').slice(0, 80),
    bruttoCent: cent(r.brutto) ?? cent(r.zahlbar),
    datum: /^\d{4}-\d{2}-\d{2}$/.test(r.datum) ? r.datum : undefined,
    ustSatz: satz === 19 || satz === 7 || satz === 0 ? satz : undefined,
  };
}

async function pdfText(bytes: Uint8Array): Promise<{ text: string; doc: any }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  let text = '';
  for (let i = 1; i <= Math.min(doc.numPages, 3); i++) {
    const seite = await doc.getPage(i);
    const inhalt = await seite.getTextContent();
    // Zeilen anhand der y-Position wieder zusammensetzen
    const zeilen = new Map<number, { x: number; s: string }[]>();
    for (const it of inhalt.items as any[]) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5] / 3) * 3;
      (zeilen.get(y) ?? zeilen.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str });
    }
    text += [...zeilen.entries()].sort((a, b) => b[0] - a[0]).map(([, t]) => t.sort((a, b) => a.x - b.x).map((x) => x.s).join(' ')).join('\n') + '\n';
  }
  return { text, doc };
}

async function ocr(bild: Blob | HTMLCanvasElement, fortschritt?: (t: string) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  fortschritt?.('Lade Texterkennung … (beim ersten Mal einige Sekunden)');
  // Alles von der eigenen Seite laden (public/ocr), kein fremdes CDN
  const basis = new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href;
  const w = await createWorker('deu', 1, {
    workerPath: basis + 'worker.min.js',
    corePath: basis,
    langPath: basis,
    logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') fortschritt?.(`Lese Beleg … ${Math.round(m.progress * 100)} %`); },
  });
  try {
    const { data } = await w.recognize(bild as any);
    return data.text;
  } finally { await w.terminate(); }
}

/** Fotos vor der Erkennung verkleinern (schneller, weniger Speicher) */
async function verkleinern(datei: Blob, max = 2000): Promise<Blob | HTMLCanvasElement> {
  try {
    const bmp = await createImageBitmap(datei);
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (f === 1) return datei;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  } catch { return datei; }
}

export async function erkenneBeleg(datei: File, fortschritt?: (t: string) => void): Promise<Erkannt | null> {
  const bytes = new Uint8Array(await datei.arrayBuffer());
  const istPdf = /pdf$/i.test(datei.type) || /\.pdf$/i.test(datei.name);
  const istXml = /xml/i.test(datei.type) || /\.xml$/i.test(datei.name);
  if (istXml) return ausERechnung(liesXml(new TextDecoder().decode(bytes)));
  if (istPdf) {
    try { const x = await xmlAusPdf(bytes); if (x) return ausERechnung(liesXml(x.xml)); } catch { /* kein ZUGFeRD */ }
    const { text, doc } = await pdfText(bytes);
    if (text.replace(/\s/g, '').length > 40) return { quelle: 'PDF-Text', ...belegAusText(text) };
    // Gescanntes PDF: erste Seite als Bild erkennen
    const seite = await doc.getPage(1);
    const vp = seite.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await seite.render({ canvasContext: c.getContext('2d')!, viewport: vp, canvas: c }).promise;
    return { quelle: 'Texterkennung', ...belegAusText(await ocr(c, fortschritt)) };
  }
  if (/^image\//.test(datei.type) || /\.(jpe?g|png|webp|heic)$/i.test(datei.name)) {
    return { quelle: 'Texterkennung', ...belegAusText(await ocr(await verkleinern(datei), fortschritt)) };
  }
  return null;
}
