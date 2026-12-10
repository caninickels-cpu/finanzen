import { useState } from 'preact/hooks';
import { Icon } from '../icons';
import type { Erkannt } from '../kern/belegerkennung';

/** „Beleg fotografieren oder hochladen“ – liest den Beleg aus und meldet, was erkannt wurde. */
export function BelegFeld({ uebernehmen, onDatei }: {
  /** Erkannte Werte ins Formular übernehmen; gibt die Namen der gefüllten Felder zurück */
  uebernehmen: (e: Erkannt) => string[];
  onDatei?: (d: File | null) => void;
}) {
  const [datei, setDatei] = useState<File | null>(null);
  const [lesen, setLesen] = useState('');
  const [ergebnis, setErgebnis] = useState<{ quelle: string; felder: string[] } | null>(null);
  const gewaehlt = async (d: File | null) => {
    setDatei(d); onDatei?.(d); setErgebnis(null);
    if (!d) return;
    setLesen('Lese Beleg …');
    try {
      const { erkenneBeleg } = await import('../kern/belegerkennung');
      const e = await erkenneBeleg(d, setLesen);
      setErgebnis(e ? { quelle: e.quelle, felder: uebernehmen(e) } : { quelle: '', felder: [] });
    } catch (err) {
      console.error(err);
      setErgebnis({ quelle: 'fehler', felder: [] });
    } finally { setLesen(''); }
  };
  return (
    <label class={`beleg-upload ${datei ? 'hat' : ''}`}>
      <input type="file" accept="image/*,.pdf,.xml" onChange={(e) => gewaehlt((e.target as HTMLInputElement).files?.[0] ?? null)} />
      <span class="symbol"><Icon n={datei ? 'beleg' : 'kamera'} groesse={22} /></span>
      <span style="flex:1;min-width:0">
        {datei ? <b class="dateiname">{datei.name}</b> : <b>Beleg fotografieren oder hochladen</b>}
        <span class="grau">{lesen || (ergebnis
          ? (ergebnis.felder.length ? `Erkannt (${ergebnis.quelle}): ${ergebnis.felder.join(', ')} – bitte kurz prüfen`
            : ergebnis.quelle === 'fehler' ? 'Beleg konnte nicht gelesen werden – bitte selbst eintragen' : 'Nichts Eindeutiges gefunden – bitte selbst eintragen')
          : 'Kassenbon, Rechnung oder PDF aus der E-Mail – Betrag, Datum und Titel werden erkannt')}</span>
      </span>
      {lesen ? <span class="dreher" /> : <span class="knopf zweit klein-knopf">{datei ? 'Ändern' : 'Auswählen'}</span>}
    </label>
  );
}
