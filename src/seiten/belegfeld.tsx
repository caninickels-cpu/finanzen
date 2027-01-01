import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../icons';
import type { Erkannt } from '../kern/belegerkennung';

// Beleg, der über „+ → Beleg fotografieren“ aufgenommen wurde und vom Formular übernommen wird
let ausstehend: File | null = null;

/** Eintrag fürs „+“-Menü: öffnet direkt die Kamera, danach das Formular mit dem Foto */
export function BelegSchnell({ ziel, nurSymbol = false }: { ziel: string; nurSymbol?: boolean }) {
  return (
    <label class={`plus-foto ${nurSymbol ? 'nur-symbol' : ''}`} title="Beleg fotografieren" aria-label="Beleg fotografieren">
      <input type="file" accept="image/*" capture="environment" onChange={(e) => {
        const d = (e.target as HTMLInputElement).files?.[0];
        if (!d) return;
        ausstehend = d;
        location.hash = ziel;
      }} />
      <Icon n="kamera" /> {!nurSymbol && 'Beleg fotografieren'}
    </label>
  );
}

/** Kompakte Zeile im Formular: „Foto“ oder „Datei“ – liest den Beleg aus und meldet, was erkannt wurde. */
export function BelegFeld({ uebernehmen, onDatei }: {
  /** Erkannte Werte ins Formular übernehmen; gibt die Namen der gefüllten Felder zurück */
  uebernehmen: (e: Erkannt) => string[];
  onDatei?: (d: File | null) => void;
}) {
  const [datei, setDatei] = useState<File | null>(null);
  const [lesen, setLesen] = useState('');
  const [ergebnis, setErgebnis] = useState<{ ok: boolean; text: string } | null>(null);
  const gewaehlt = async (d: File | null) => {
    setDatei(d); onDatei?.(d); setErgebnis(null);
    if (!d) return;
    setLesen('Lese Beleg …');
    try {
      const { erkenneBeleg } = await import('../kern/belegerkennung');
      const e = await erkenneBeleg(d, setLesen);
      const felder = e ? uebernehmen(e) : [];
      setErgebnis(felder.length ? { ok: true, text: `${felder.join(', ')} erkannt – bitte kurz prüfen` } : { ok: false, text: 'Nichts Eindeutiges gefunden – bitte selbst eintragen' });
    } catch (err) {
      console.error(err);
      setErgebnis({ ok: false, text: 'Konnte nicht gelesen werden – bitte selbst eintragen' });
    } finally { setLesen(''); }
  };
  useEffect(() => { if (ausstehend) { const d = ausstehend; ausstehend = null; gewaehlt(d); } }, []);
  const wahl = (e: Event) => gewaehlt((e.target as HTMLInputElement).files?.[0] ?? null);

  return (
    <div class="belegzeile">
      <div class="belegknoepfe">
        <label class="beleg-chip haupt"><input type="file" accept="image/*" capture="environment" onChange={wahl} /><Icon n="kamera" groesse={17} /> Foto</label>
        <label class="beleg-chip"><input type="file" accept="image/*,.pdf,.xml" onChange={wahl} /><Icon n="download" groesse={17} /> Datei / PDF</label>
        {!datei && !lesen && <span class="hinweis">Beleg wird automatisch ausgelesen</span>}
      </div>
      {(datei || lesen) && (
        <div class={`belegstatus ${ergebnis ? (ergebnis.ok ? 'ok' : 'warn') : ''}`}>
          {lesen ? <span class="dreher" /> : <Icon n={ergebnis?.ok ? 'haken' : 'beleg'} groesse={16} />}
          <span class="name">{datei?.name}</span>
          <span class="text">{lesen || ergebnis?.text}</span>
        </div>
      )}
    </div>
  );
}
