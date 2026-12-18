import { Icon } from './icons';
import { useApp } from './app';
import type { IndexEintrag } from './speicher/daten';
import { heute } from './speicher/daten';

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

export function StatusBadge({ e }: { e: IndexEintrag }) {
  if (e.art === 'storno') return <span class="badge b-storno">Storno</span>;
  if (e.status === 'storniert') return <span class="badge b-storniert">storniert</span>;
  if (e.bezahltAm) return <span class="badge b-bezahlt">bezahlt</span>;
  if (e.faelligAm && e.faelligAm < heute()) return <span class="badge b-ueberfaellig">überfällig</span>;
  return <span class="badge b-offen">offen</span>;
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

/** „Bezahlt“ mit einem Tipp – direkt in der Liste, ohne die Rechnung zu öffnen */
export function BezahltKnopf({ e }: { e: IndexEintrag }) {
  const { daten, aktion, melde } = useApp();
  const orig = e.art === 'storno' && e.bezugNummer ? daten.aktiv?.index.rechnungen.find((x) => x.nummer === e.bezugNummer) : undefined;
  const erstattung = !!orig?.bezahltAm;
  if (!(e.art === 'rechnung' || erstattung) || e.status !== 'ausgestellt' || e.bezahltAm) return null;
  return (
    <button type="button" class="knopf zweit klein-knopf bezahlt-knopf" onClick={async (x) => {
      x.stopPropagation();
      const ok = await aktion('Speichere Zahlung …', async () => { await daten.zahlung(e.nummer, new Date().toISOString().slice(0, 10)); return true; });
      if (ok) melde('ok', erstattung ? `Erstattung zu ${e.nummer} erfasst (heute).` : `${e.nummer} als bezahlt markiert (heute).`);
    }}><Icon n="haken" groesse={15} /> {erstattung ? 'Erstattet' : 'Bezahlt'}</button>
  );
}
