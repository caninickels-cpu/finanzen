import { useRef, useState } from 'preact/hooks';


export function datum(iso?: string): string {
  if (!iso) return '';
  const [j, m, t] = iso.slice(0, 10).split('-');
  return `${t}.${m}.${j}`;
}

export function herunterladen(bytes: Uint8Array | string, name: string, typ: string) {
  const blob = new Blob([bytes as BlobPart], { type: typ });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pdfUrl(bytes: Uint8Array): string {
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
}


export function Feld(p: {
  label: string;
  wert?: string | number;
  setze: (v: string) => void;
  typ?: string;
  breite?: number;
  pflicht?: boolean;
  platzhalter?: string;
  hilfe?: string;
  mehrzeilig?: boolean;
}) {
  return (
    <div class={`feld s${p.breite ?? 2}`}>
      <label>{p.label}{p.pflicht ? ' *' : ''}</label>
      {p.mehrzeilig ? (
        <textarea value={p.wert ?? ''} placeholder={p.platzhalter} onInput={(e) => p.setze((e.target as HTMLTextAreaElement).value)} />
      ) : (
        <input type={(p.typ ?? 'text') as any} value={p.wert ?? ''} placeholder={p.platzhalter} onInput={(e) => p.setze((e.target as HTMLInputElement).value)} />
      )}
      {p.hilfe && <span class="hilfe">{p.hilfe}</span>}
    </div>
  );
}

/** Kleine Umschalter oben auf zusammengehörenden Seiten (z. B. Ausgaben | E-Rechnungen empfangen) */
export function Unterreiter({ eintraege }: { eintraege: [pfad: string, text: string, zahl?: number][] }) {
  const jetzt = location.hash.slice(1).split('?')[0];
  return (
    <div class="unterreiter">
      {eintraege.map(([pfad, text, zahl]) => (
        <a href={`#${pfad}`} class={jetzt === pfad || jetzt.startsWith(pfad + '/') ? 'aktiv' : ''}>{text}{zahl ? <span class="zahl">{zahl}</span> : null}</a>
      ))}
    </div>
  );
}


/** Datum wie bei Apple: „Heute“, „Gestern“, „2. Jan.“ (mit Jahr, wenn nicht dieses Jahr) */
export function datumKurz(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso.slice(0, 10) + 'T12:00');
  const h = new Date(); h.setHours(12, 0, 0, 0);
  const tage = Math.round((h.getTime() - d.getTime()) / 864e5);
  if (tage === 0) return 'Heute';
  if (tage === 1) return 'Gestern';
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', ...(d.getFullYear() !== h.getFullYear() ? { year: 'numeric' } : {}) });
}

/**
 * Eine Listenzeile im Apple-Stil: Titel, graue Unterzeile, Betrag rechts.
 * Nach links wischen zeigt „Löschen“ (am Computer: beim Darüberfahren).
 */
export function Zeile({ titel, unter, rechts, rechtsKlasse = '', onTipp, onLoeschen, loeschenFrage }: {
  titel: preact.ComponentChildren; unter?: preact.ComponentChildren; rechts?: preact.ComponentChildren; rechtsKlasse?: string;
  onTipp?: () => void; onLoeschen?: () => void; loeschenFrage?: string;
}) {
  const [x, setX] = useState(0);
  const start = useRef<{ x: number; y: number; basis: number; seitlich?: boolean } | null>(null);
  const BREIT = 88;
  const loeschen = () => { if (!loeschenFrage || confirm(loeschenFrage)) onLoeschen?.(); setX(0); };
  return (
    <div class={`ios-zeile ${onLoeschen ? 'wischbar' : ''}`}>
      {onLoeschen && <button type="button" class="ios-loeschen" onClick={loeschen} tabIndex={x ? 0 : -1} aria-label="Löschen">Löschen</button>}
      <div class={`ios-inhalt ${onTipp ? 'klickbar' : ''}`} style={{ transform: `translateX(${x}px)`, transition: start.current ? 'none' : 'transform .25s cubic-bezier(.2,.8,.2,1)' }}
        onClick={() => { if (x) { setX(0); return; } onTipp?.(); }}
        onTouchStart={(e) => { if (!onLoeschen) return; const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY, basis: x }; }}
        onTouchMove={(e) => {
          const s = start.current; if (!s) return; const t = e.touches[0];
          const dx = t.clientX - s.x, dy = t.clientY - s.y;
          if (s.seitlich === undefined && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) s.seitlich = Math.abs(dx) > Math.abs(dy);
          if (s.seitlich) setX(Math.max(-BREIT - 20, Math.min(0, s.basis + dx)));
        }}
        onTouchEnd={() => { const s = start.current; start.current = null; if (!s) return; setX((v) => (v < -BREIT / 2 ? -BREIT : 0)); }}>
        <div class="ios-text"><span class="ios-titel">{titel}</span>{unter && <span class="ios-unter">{unter}</span>}</div>
        {rechts !== undefined && <span class={`ios-rechts ${rechtsKlasse}`}>{rechts}</span>}
        {onTipp && <svg class="ios-pfeil" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg>}
        {onLoeschen && <button type="button" class="ios-maus-weg" onClick={(e) => { e.stopPropagation(); loeschen(); }} aria-label="Löschen" title="Löschen">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" /></svg>
        </button>}
      </div>
    </div>
  );
}
