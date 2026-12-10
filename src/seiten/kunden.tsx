import { useState } from 'preact/hooks';
import { useApp } from '../app';
import type { Kunde } from '../kern/typen';
import { pruefeKunde } from '../kern/pruefung';
import { neueId } from '../speicher/daten';
import { Feld } from '../ui';

export function KundenListe() {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const anzahl = (id: string) => fd.index.rechnungen.filter((r) => r.kundeId === id).length;
  return (
    <>
      <div class="leiste"><h1 style="margin:0">Kunden</h1>
        <div class="rechts"><a class="knopf" href="#/kunden/neu">+ Kunde anlegen</a></div></div>
      <table class="liste">
        <tr><th>Nr.</th><th>Name</th><th>Ort</th><th>Art</th><th class="r">Rechnungen</th></tr>
        {fd.kunden.map((k) => (
          <tr class="klick" onClick={() => gehe(`/kunden/${k.id}`)}>
            <td class="grau">{k.kundennummer}</td>
            <td><b>{k.name}</b>{k.zusatz && <><br /><span class="klein grau">{k.zusatz}</span></>}</td>
            <td>{k.plz} {k.ort}</td>
            <td>{k.leitwegId ? <span class="badge b-storno">Behörde</span> : k.istUnternehmen ? 'Unternehmen' : 'Privat'}</td>
            <td class="r">{anzahl(k.id)}</td>
          </tr>
        ))}
        {!fd.kunden.length && <tr><td colSpan={5} class="leer">Noch keine Kunden.</td></tr>}
      </table>
    </>
  );
}

const LEER: Kunde = { id: '', kundennummer: '', name: '', zusatz: '', strasse: '', plz: '', ort: '', land: 'DE', email: '', ustIdNr: '', leitwegId: '', istUnternehmen: true };

export function KundeFormular({ id }: { id?: string }) {
  const { daten, aktion, gehe, melde } = useApp();
  const vorhanden = id ? daten.aktiv!.kunden.find((k) => k.id === id) : undefined;
  const [k, setK] = useState<Kunde>(vorhanden ? { ...LEER, ...vorhanden } : { ...LEER, id: neueId() });
  const [fehler, setFehler] = useState<string[]>([]);
  const s = (f: keyof Kunde) => (v: string) => setK({ ...k, [f]: v });
  const zurueck = new URLSearchParams(location.hash.split('?')[1] ?? '').get('zurueck');

  async function speichern(e: Event) {
    e.preventDefault();
    const fe = pruefeKunde(k);
    setFehler(fe);
    if (fe.length) return;
    const gespeichert = await aktion('Speichere Kunde …', () => daten.kundeSpeichern({ ...k, land: (k.land || 'DE').toUpperCase() }));
    if (gespeichert) {
      melde('ok', 'Kunde gespeichert.');
      gehe(zurueck ? `${zurueck}?kunde=${gespeichert.id}` : '/kunden');
    }
  }

  return (
    <form onSubmit={speichern}>
      <h1>{vorhanden ? 'Kunde bearbeiten' : 'Neuer Kunde'}</h1>
      {fehler.length > 0 && <div class="meldung fehler">{fehler.join('\n')}</div>}
      <div class="karte"><div class="raster">
        <Feld label="Name / Firma" wert={k.name} setze={s('name')} breite={4} pflicht />
        <Feld label="Kundennummer" wert={k.kundennummer} setze={s('kundennummer')} platzhalter="automatisch" />
        <Feld label="Zusatz (Ansprechpartner, Abteilung)" wert={k.zusatz} setze={s('zusatz')} breite={6} />
        <Feld label="Straße und Hausnr." wert={k.strasse} setze={s('strasse')} breite={3} pflicht />
        <Feld label="PLZ" wert={k.plz} setze={s('plz')} breite={1} pflicht />
        <Feld label="Ort" wert={k.ort} setze={s('ort')} breite={1} pflicht />
        <Feld label="Land" wert={k.land} setze={s('land')} breite={1} hilfe="DE, AT, …" />
        <Feld label="E-Mail für Rechnungen" wert={k.email} setze={s('email')} typ="email" breite={3} hilfe="Pflicht für die E-Rechnung (außer bei Behörden mit Leitweg-ID)" />
        <Feld label="USt-IdNr. des Kunden" wert={k.ustIdNr} setze={s('ustIdNr')} breite={3} />
        <label class="check s3">
          <input type="checkbox" checked={k.istUnternehmen} onChange={(e) => setK({ ...k, istUnternehmen: (e.target as HTMLInputElement).checked })} />
          <span>Kunde ist ein Unternehmen<br /><span class="hilfe">Bei Unternehmen ist die E-Rechnung Pflicht (B2B).</span></span>
        </label>
        <Feld label="Leitweg-ID (nur Behörden)" wert={k.leitwegId} setze={s('leitwegId')} breite={3} platzhalter="z. B. 991-12345-67" />
      </div></div>
      <div class="leiste">
        <button class="knopf gross">Speichern</button>
        <a class="knopf zweit" href={zurueck ? `#${zurueck}` : '#/kunden'}>Abbrechen</a>
      </div>
    </form>
  );
}
