import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { EINHEITEN, einheitText, type Produkt } from '../kern/typen';
import { neueId } from '../speicher/daten';
import { Icon } from '../icons';

const leer = (): Produkt => ({ id: neueId(), name: '', einheit: 'DAY', preisCent: 0, ustSatz: 19 });

/** Produkte & Leistungen der Firma – einmal anlegen, in Rechnungen nur noch auswählen */
export function ProdukteListe() {
  const { daten } = useApp();
  const fd = daten.aktiv!;
  const liste = [...(fd.firma.produkte ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const neu = new URLSearchParams(location.hash.split('?')[1] ?? '').has('neu');
  const [bearb, setBearb] = useState<Produkt | null>(neu ? leer() : null);
  return (
    <>
      <div class="kopfzeile">
        <div><h1>Produkte</h1><p class="unter">Leistungen mit festem Preis – beim Rechnung schreiben nur noch auswählen</p></div>
        {!bearb && <div class="rechts"><button class="knopf" onClick={() => setBearb(leer())}><Icon n="plus" groesse={18} /> Neues Produkt</button></div>}
      </div>
      {bearb && <ProduktFormular key={bearb.id} p={bearb} schliessen={() => setBearb(null)} />}
      {liste.length > 0 ? (
        <table class="liste handykarten">
          <tr><th>Produkt</th><th>Einheit</th><th>USt.</th><th class="r">Preis netto</th><th /></tr>
          {liste.map((p) => (
            <tr class="klick" onClick={() => { setBearb({ ...p }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              <td class="hk-titel"><b>{p.name}</b>{p.details && <div class="klein grau">{p.details}</div>}</td>
              <td class="hk-neben">pro {einheitText(p.einheit)}</td>
              <td class="hk-datum">{p.ustSatz} %</td>
              <td class="r zahlen hk-betrag">{euro(p.preisCent)}</td>
              <td class="pfeil hk-weg"><Icon n="stift" groesse={16} /></td>
            </tr>
          ))}
        </table>
      ) : !bearb && (
        <div class="karte leer"><div class="gross">Noch keine Produkte</div>
          Legt hier an, was ihr immer wieder berechnet – zum Beispiel „Travel Day“ mit Tagessatz. Beim Rechnung schreiben wählt ihr es dann einfach aus.<br /><br />
          <button class="knopf" onClick={() => setBearb(leer())}><Icon n="plus" groesse={18} /> Erstes Produkt anlegen</button></div>
      )}
    </>
  );
}

function ProduktFormular({ p, schliessen }: { p: Produkt; schliessen: () => void }) {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const [x, setX] = useState(p);
  const [preis, setPreis] = useState(p.preisCent ? euro(p.preisCent, false) : '');
  const vorhanden = (fd.firma.produkte ?? []).some((y) => y.id === p.id);
  const speichern = async (liste: Produkt[], text: string) => {
    if (await aktion('Speichere …', async () => { await daten.firmaSpeichern({ ...fd.firma, produkte: liste }); return true; })) { melde('ok', text); schliessen(); }
  };
  return (
    <form class="karte" onSubmit={async (e) => {
      e.preventDefault();
      if (!x.name.trim()) return melde('fehler', 'Bitte einen Namen eingeben.');
      let cent: number;
      try { cent = euroZuCent(preis || '0'); } catch (err) { return melde('fehler', (err as Error).message); }
      const neu = { ...x, name: x.name.trim(), details: x.details?.trim() || undefined, preisCent: cent };
      const alt = fd.firma.produkte ?? [];
      await speichern(vorhanden ? alt.map((y) => (y.id === neu.id ? neu : y)) : [...alt, neu], `„${neu.name}“ gespeichert.`);
    }}>
      <div class="leiste" style="margin:0 0 12px"><h2 style="margin:0">{vorhanden ? 'Produkt bearbeiten' : 'Neues Produkt'}</h2>
        <button type="button" class="weg rechts" onClick={schliessen} aria-label="Schließen"><Icon n="kreuz" groesse={18} /></button></div>
      <div class="raster">
        <div class="feld s3"><label>Name</label><input type="text" value={x.name} placeholder="z. B. Travel Day" onInput={(e) => setX({ ...x, name: (e.target as HTMLInputElement).value })} required /></div>
        <div class="feld s3"><label>Zusätzlicher Text (optional)</label><input type="text" value={x.details ?? ''} placeholder="z. B. inkl. An- und Abreise" onInput={(e) => setX({ ...x, details: (e.target as HTMLInputElement).value })} /></div>
        <div class="feld s2"><label>Preis netto (€)</label><input type="text" inputMode="decimal" value={preis} placeholder="0,00" onInput={(e) => setPreis((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s2"><label>pro</label><select value={x.einheit} onChange={(e) => setX({ ...x, einheit: (e.target as HTMLSelectElement).value })}>
          {EINHEITEN.map((u) => <option value={u.code}>{u.text}</option>)}</select></div>
        <div class="feld s2"><label>Umsatzsteuer</label><select value={String(x.ustSatz)} onChange={(e) => setX({ ...x, ustSatz: Number((e.target as HTMLSelectElement).value) })}>
          <option value="19">19 %</option><option value="7">7 %</option><option value="0">0 %</option></select></div>
      </div>
      <div class="leiste" style="margin:14px 0 0">
        <button class="knopf">Speichern</button>
        {vorhanden && <button type="button" class="knopf text" style="margin-left:auto;color:var(--rot)" onClick={() => confirm(`„${p.name}“ löschen?`) && speichern((fd.firma.produkte ?? []).filter((y) => y.id !== p.id), 'Produkt gelöscht.')}>Löschen</button>}
      </div>
    </form>
  );
}
