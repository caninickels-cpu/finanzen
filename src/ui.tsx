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

/** Kurzes Vibrieren als Rückmeldung */
const tippen = (ms = 12) => { try { navigator.vibrate?.(ms); } catch { /* egal */ } };

export interface Aktion { text: string; fn: () => void; rot?: boolean }

/** Langes Drücken (0,5 s ohne Bewegung) löst fn aus */
export function useLangDruck(fn: () => void) {
  const t = useRef<number | undefined>(undefined);
  const p = useRef<{ x: number; y: number } | null>(null);
  const stopp = () => { clearTimeout(t.current); p.current = null; };
  return {
    onTouchStart: (e: TouchEvent) => { const x = e.touches[0]; p.current = { x: x.clientX, y: x.clientY }; t.current = window.setTimeout(() => { p.current = null; tippen(20); fn(); }, 500); },
    onTouchMove: (e: TouchEvent) => { const x = e.touches[0]; if (p.current && (Math.abs(x.clientX - p.current.x) > 8 || Math.abs(x.clientY - p.current.y) > 8)) stopp(); },
    onTouchEnd: stopp,
    onContextMenu: (e: Event) => { e.preventDefault(); fn(); },
  };
}

/** Kleines Menü nach langem Drücken */
export function KontextMenue({ titel, aktionen, zu }: { titel: string; aktionen: Aktion[]; zu: () => void }) {
  return (
    <>
      <div class="schleier an kontext-schleier" onClick={zu} />
      <div class="kontext-menue" role="menu" aria-label={titel}>
        <div class="kontext-titel">{titel}</div>
        {aktionen.map((a) => <button type="button" role="menuitem" class={a.rot ? 'rot' : ''} onClick={() => { zu(); a.fn(); }}>{a.text}</button>)}
        <button type="button" class="abbrechen" onClick={zu}>Abbrechen</button>
      </div>
    </>
  );
}

/**
 * Eine Listenzeile im Apple-Stil: Titel, graue Unterzeile, Betrag rechts.
 * Nach links wischen zeigt „Löschen“ (am Computer: beim Darüberfahren), lange drücken öffnet ein Menü.
 */
export function Zeile({ titel, unter, rechts, rechtsKlasse = '', onTipp, onLoeschen, aktionen }: {
  titel: preact.ComponentChildren; unter?: preact.ComponentChildren; rechts?: preact.ComponentChildren; rechtsKlasse?: string;
  onTipp?: () => void; onLoeschen?: () => void; loeschenFrage?: string; aktionen?: Aktion[];
}) {
  const [x, setX] = useState(0);
  const [menue, setMenue] = useState(false);
  const start = useRef<{ x: number; y: number; basis: number; seitlich?: boolean } | null>(null);
  const BREIT = 88;
  const loeschen = () => { tippen(); setX(0); onLoeschen?.(); };
  const liste: Aktion[] = aktionen ?? [...(onTipp ? [{ text: 'Bearbeiten', fn: onTipp }] : []), ...(onLoeschen ? [{ text: 'Löschen', fn: loeschen, rot: true }] : [])];
  const lang = useLangDruck(() => { if (liste.length) setMenue(true); });
  return (
    <div class={`ios-zeile ${onLoeschen ? 'wischbar' : ''}`}>
      {onLoeschen && <button type="button" class="ios-loeschen" onClick={loeschen} tabIndex={x ? 0 : -1} aria-label="Löschen">Löschen</button>}
      <div class={`ios-inhalt ${onTipp ? 'klickbar' : ''}`} style={{ transform: `translateX(${x}px)`, transition: start.current ? 'none' : 'transform .25s cubic-bezier(.2,.8,.2,1)' }}
        onClick={() => { if (x) { setX(0); return; } onTipp?.(); }}
        onContextMenu={lang.onContextMenu}
        onTouchStart={(e) => { lang.onTouchStart(e); if (!onLoeschen) return; const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY, basis: x }; }}
        onTouchMove={(e) => {
          lang.onTouchMove(e);
          const s = start.current; if (!s) return; const t = e.touches[0];
          const dx = t.clientX - s.x, dy = t.clientY - s.y;
          if (s.seitlich === undefined && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) s.seitlich = Math.abs(dx) > Math.abs(dy);
          if (s.seitlich) setX(Math.max(-BREIT - 20, Math.min(0, s.basis + dx)));
        }}
        onTouchEnd={() => { lang.onTouchEnd(); const s = start.current; start.current = null; if (!s) return; setX((v) => (v < -BREIT / 2 ? -BREIT : 0)); }}>
        <div class="ios-text"><span class="ios-titel">{titel}</span>{unter && <span class="ios-unter">{unter}</span>}</div>
        {rechts !== undefined && <span class={`ios-rechts ${rechtsKlasse}`}>{rechts}</span>}
        {onTipp && <svg class="ios-pfeil" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg>}
        {onLoeschen && <button type="button" class="ios-maus-weg" onClick={(e) => { e.stopPropagation(); loeschen(); }} aria-label="Löschen" title="Löschen">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" /></svg>
        </button>}
      </div>
      {menue && <KontextMenue titel={typeof titel === 'string' ? titel : ''} aktionen={liste} zu={() => setMenue(false)} />}
    </div>
  );
}

/** Abhak-Liste wie in „Erinnerungen“: Kreis füllt sich, Text wird durchgestrichen, dann gleitet der Eintrag weg */
export function AbhakListe<T extends { id: string; text: string }>({ eintraege, neben, onAbhaken, aktionen, neu, leer }: {
  eintraege: T[]; neben?: (e: T) => preact.ComponentChildren; onAbhaken: (e: T) => void; aktionen?: (e: T) => Aktion[];
  /** Eingabezeile „Neuer Eintrag“ oben in der Liste */
  neu?: { platzhalter: string; label: string; wert: string; setWert: (t: string) => void; absenden: () => void; feld?: preact.RefObject<HTMLInputElement | null> };
  leer?: string;
}) {
  const [fertig, setFertig] = useState<Record<string, true>>({});
  const [menue, setMenue] = useState<T | null>(null);
  const haken = (e: T) => {
    if (fertig[e.id]) return;
    tippen();
    setFertig((f) => ({ ...f, [e.id]: true }));
    setTimeout(() => { onAbhaken(e); setFertig((f) => { const g = { ...f }; delete g[e.id]; return g; }); }, 550);
  };
  return (
    <>
    <div class="karte abhak-liste" style="padding:6px 0" hidden={!eintraege.length && !neu}>
      {neu && <form class="abhak-neu" onSubmit={(e) => { e.preventDefault(); neu.absenden(); }}>
        <span class="abhak-kreis" aria-hidden="true" />
        <input ref={neu.feld} type="text" enterKeyHint="done" value={neu.wert} onInput={(e) => neu.setWert((e.target as HTMLInputElement).value)} placeholder={neu.platzhalter} aria-label={neu.label} />
      </form>}
      {eintraege.map((e) => <AbhakZeile key={e.id} e={e} fertig={!!fertig[e.id]} neben={neben?.(e)} haken={() => haken(e)} lang={() => aktionen && setMenue(e)} />)}
      {menue && aktionen && <KontextMenue titel={menue.text} aktionen={aktionen(menue)} zu={() => setMenue(null)} />}
    </div>
    {!eintraege.length && leer && <p class="leer-text">{leer}</p>}
    </>
  );
}
function AbhakZeile({ e, fertig, neben, haken, lang }: { e: { text: string }; fertig: boolean; neben?: preact.ComponentChildren; haken: () => void; lang: () => void }) {
  const druck = useLangDruck(lang);
  return (
    <div class={`check einkauf ${fertig ? 'fertig' : ''}`} {...druck}>
      <button type="button" class="abhak-knopf" role="checkbox" aria-checked={fertig} aria-label={`${e.text} abhaken`} onClick={(ev) => { ev.stopPropagation(); haken(); }}>
        <span class="abhak-punkt" />
      </button>
      <span class="abhak-text">{e.text}</span>
      {neben}
    </div>
  );
}

/** Ganz oben nach unten ziehen = neu laden */
export function ZiehenZumAktualisieren({ onAktualisieren, children }: { onAktualisieren: () => Promise<void>; children: preact.ComponentChildren }) {
  const [zug, setZug] = useState(0);
  const [laedt, setLaedt] = useState(false);
  const s = useRef<number | null>(null);
  const weg = useRef(0);
  return (
    <div
      onTouchStart={(e) => { s.current = window.scrollY <= 0 && !laedt ? e.touches[0].clientY : null; }}
      onTouchMove={(e) => { if (s.current === null) return; const d = e.touches[0].clientY - s.current; weg.current = d > 0 ? Math.min(90, d * 0.5) : 0; setZug(weg.current); }}
      onTouchEnd={async () => {
        if (s.current === null) return; s.current = null;
        if (weg.current >= 60) { weg.current = 0; tippen(); setLaedt(true); setZug(44); try { await onAktualisieren(); } finally { setLaedt(false); setZug(0); } } else setZug(0);
      }}>
      <div class={`zieh-anzeige ${laedt ? 'laedt' : ''}`} style={{ height: `${zug}px`, opacity: Math.min(1, zug / 60) }}><span /></div>
      {children}
    </div>
  );
}
