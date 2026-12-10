import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons';
import { pdfUrl } from './ui';

/**
 * Zeigt ein PDF als Bilder an (pdf.js). Funktioniert auch auf iPhone und Android,
 * wo PDFs in einem <iframe> nicht oder nur als erste Seite angezeigt werden.
 */
export function PdfVorschau({ bytes, dateiname }: { bytes: Uint8Array; dateiname?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [fehler, setFehler] = useState<string>();
  const [laedt, setLaedt] = useState(true);

  useEffect(() => {
    let abbruch = false;
    (async () => {
      setLaedt(true); setFehler(undefined);
      try {
        const pdfjs = await import('pdfjs-dist');
        const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
        const ziel = box.current;
        if (!ziel || abbruch) return;
        ziel.innerHTML = '';
        const breite = Math.min(ziel.clientWidth || 800, 900);
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        for (let i = 1; i <= doc.numPages; i++) {
          const seite = await doc.getPage(i);
          const basis = seite.getViewport({ scale: 1 });
          const vp = seite.getViewport({ scale: (breite / basis.width) * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          canvas.style.width = '100%';
          canvas.className = 'pdf-seite';
          ziel.appendChild(canvas);
          await seite.render({ canvas, viewport: vp } as any).promise;
          if (abbruch) return;
        }
      } catch (e) {
        if (!abbruch) setFehler((e as Error).message);
      }
      if (!abbruch) setLaedt(false);
    })();
    return () => { abbruch = true; };
  }, [bytes]);

  const oeffnen = () => {
    const a = document.createElement('a');
    a.href = pdfUrl(bytes);
    a.download = dateiname ?? 'Rechnung.pdf';
    a.target = '_blank';
    a.click();
  };

  return (
    <div class="pdf-vorschau">
      <div class="pdf-leiste">
        <span class="grau">{laedt ? 'Vorschau wird erstellt …' : 'Vorschau'}</span>
        <button type="button" class="knopf zweit klein-knopf" onClick={oeffnen}><Icon n="download" groesse={16} /> PDF öffnen</button>
      </div>
      {fehler && <div class="meldung fehler">Vorschau nicht möglich: {fehler}. Über „PDF öffnen“ geht es trotzdem.</div>}
      <div ref={box} class="pdf-seiten" />
    </div>
  );
}

/** Vorschau als Fenster über der Seite (z. B. Muster-Rechnung). */
export function PdfFenster({ bytes, schliessen, dateiname }: { bytes: Uint8Array; schliessen: () => void; dateiname?: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && schliessen();
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, []);
  return (
    <div class="pdf-fenster" onClick={(e) => e.target === e.currentTarget && schliessen()}>
      <div class="pdf-fenster-innen">
        <button type="button" class="pdf-zu" onClick={schliessen} aria-label="Schließen"><Icon n="kreuz" groesse={20} /></button>
        <PdfVorschau bytes={bytes} dateiname={dateiname} />
      </div>
    </div>
  );
}
