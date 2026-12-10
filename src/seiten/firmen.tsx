import { useState } from 'preact/hooks';
import { useApp } from '../app';
import type { Firma } from '../kern/typen';
import { pruefeFirma } from '../kern/pruefung';
import { neueId } from '../speicher/daten';
import { Feld } from '../ui';

export function FirmenListe() {
  const { daten, aktion, gehe } = useApp();
  return (
    <>
      <div class="kopfzeile">
        <div><h1>Firmen</h1><p class="unter">Jede Firma hat eigene Kunden, Rechnungen und Rechnungsnummern. Gewechselt wird oben links.</p></div>
        <div class="rechts"><a class="knopf" href="#/firmen/neu">+ Firma anlegen</a></div>
      </div>
      <table class="liste">
        <tr><th>Name</th><th>Ort</th><th>Steuer</th><th>Nummern</th><th></th></tr>
        {daten.firmen.map((f) => (
          <tr>
            <td class="fett">{f.name} {daten.aktiv?.firma.id === f.id && <span class="badge b-offen">aktiv</span>}</td>
            <td>{f.plz} {f.ort}</td>
            <td>{f.kleinunternehmer ? <span class="badge b-storno">Kleinunternehmer</span> : 'regelbesteuert'}</td>
            <td class="grau">{f.praefix}-JJJJ-0001</td>
            <td class="r">
              <a onClick={() => aktion('Lade Firma …', async () => { await daten.laden(f.id); gehe('/'); })}>auswählen</a> ·{' '}
              <a href={`#/firmen/${f.id}`}>bearbeiten</a>
            </td>
          </tr>
        ))}
      </table>
    </>
  );
}

const LEER: Firma = {
  id: '', name: '', inhaber: '', strasse: '', plz: '', ort: '', land: 'DE', telefon: '', email: '', web: '',
  steuernummer: '', ustIdNr: '', kleinunternehmer: false, bank: '', iban: '', bic: '', praefix: 'RE', zahlungszielTage: 14, fusstext: '',
};

export function FirmaFormular({ id, neu }: { id?: string; neu?: boolean }) {
  const { daten, aktion, gehe, melde } = useApp();
  const vorhanden = id ? daten.firmen.find((f) => f.id === id) : undefined;
  const [f, setF] = useState<Firma>(vorhanden ? { ...LEER, ...vorhanden } : { ...LEER, id: neueId() });
  const [logo, setLogo] = useState<{ bytes: Uint8Array; typ: 'png' | 'jpg' } | null | undefined>(undefined);
  const [fehler, setFehler] = useState<string[]>([]);
  const s = (k: keyof Firma) => (v: string) => setF({ ...f, [k]: k === 'zahlungszielTage' ? Number(v) || 0 : v });
  const istErste = daten.firmen.length === 0;

  async function speichern(e: Event) {
    e.preventDefault();
    const x = { ...f, iban: f.iban.replace(/\s/g, '').toUpperCase(), ustIdNr: f.ustIdNr?.replace(/\s/g, '').toUpperCase() };
    const fe = pruefeFirma(x);
    setFehler(fe);
    if (fe.length) return window.scrollTo(0, 0);
    const ok = await aktion('Speichere Firma …', async () => { await daten.firmaSpeichern(x, logo); return true; });
    if (ok) {
      melde('ok', vorhanden ? 'Firmendaten gespeichert. Bereits ausgestellte Rechnungen bleiben unverändert.' : `Firma „${x.name}“ angelegt.`);
      gehe(vorhanden ? '/firmen' : '/');
    }
  }

  return (
    <form onSubmit={speichern}>
      <div class="kopfzeile"><div>
        <h1>{istErste ? 'Willkommen! 👋' : neu ? 'Neue Firma' : 'Firma bearbeiten'}</h1>
        <p class="unter">{istErste ? 'Lege zuerst deine Firma an. Danach kannst du Kunden anlegen und Rechnungen schreiben. Weitere Firmen (z. B. die deiner Frau) fügst du später unter „Firmen“ hinzu.' : 'Diese Angaben stehen auf jeder Rechnung und in der E-Rechnung.'}</p>
      </div></div>
      {fehler.length > 0 && <div class="meldung fehler">{fehler.join('\n')}</div>}
      <div class="karte"><h2>Stammdaten</h2><div class="raster">
        <Feld label="Firmenname" wert={f.name} setze={s('name')} breite={4} pflicht />
        <Feld label="Inhaber/in" wert={f.inhaber} setze={s('inhaber')} />
        <Feld label="Straße und Hausnr." wert={f.strasse} setze={s('strasse')} breite={3} pflicht />
        <Feld label="PLZ" wert={f.plz} setze={s('plz')} breite={1} pflicht />
        <Feld label="Ort" wert={f.ort} setze={s('ort')} pflicht />
        <Feld label="Telefon" wert={f.telefon} setze={s('telefon')} typ="tel" pflicht hilfe="Pflicht in der E-Rechnung" />
        <Feld label="E-Mail" wert={f.email} setze={s('email')} typ="email" pflicht hilfe="Pflicht in der E-Rechnung" />
        <Feld label="Webseite" wert={f.web} setze={s('web')} />
      </div></div>

      <div class="karte"><h2>Steuer</h2><div class="raster">
        <Feld label="Steuernummer" wert={f.steuernummer} setze={s('steuernummer')} breite={3} platzhalter="z. B. 30/123/45678" />
        <Feld label="USt-IdNr." wert={f.ustIdNr} setze={s('ustIdNr')} breite={3} platzhalter="DE123456789" />
        <div class="s6 hilfe">Mindestens eins von beiden ist Pflicht.</div>
        <label class="check s6">
          <input type="checkbox" checked={f.kleinunternehmer} onChange={(e) => setF({ ...f, kleinunternehmer: (e.target as HTMLInputElement).checked })} />
          <span><b>Kleinunternehmer nach § 19 UStG</b><br /><span class="hilfe">Keine Umsatzsteuer; der Pflichthinweis kommt automatisch auf die Rechnung und in die E-Rechnung.</span></span>
        </label>
      </div></div>

      <div class="karte"><h2>Bank &amp; Rechnung</h2><div class="raster">
        <Feld label="Bank" wert={f.bank} setze={s('bank')} />
        <Feld label="IBAN" wert={f.iban} setze={s('iban')} breite={3} pflicht />
        <Feld label="BIC" wert={f.bic} setze={s('bic')} breite={1} />
        <Feld label="Präfix Rechnungsnummer" wert={f.praefix} setze={s('praefix')} hilfe={`ergibt ${f.praefix || 'RE'}-2026-0001`} />
        <Feld label="Zahlungsziel (Tage)" wert={f.zahlungszielTage} setze={s('zahlungszielTage')} typ="number" />
        <div class="feld s2">
          <label>Logo (PNG/JPG)</label>
          <input type="file" accept=".png,.jpg,.jpeg" onChange={async (e) => {
            const datei = (e.target as HTMLInputElement).files?.[0];
            if (!datei) return;
            if (datei.size > 1_000_000) return melde('fehler', 'Logo bitte kleiner als 1 MB.');
            setLogo({ bytes: new Uint8Array(await datei.arrayBuffer()), typ: /\.png$/i.test(datei.name) ? 'png' : 'jpg' });
          }} />
          {vorhanden && daten.aktiv?.firma.id === vorhanden.id && daten.aktiv.logo && logo === undefined && (
            <a class="hilfe" onClick={() => setLogo(null)}>vorhandenes Logo entfernen</a>
          )}
        </div>
        <Feld label="Zusatztext unter jeder Rechnung (optional)" wert={f.fusstext} setze={s('fusstext')} breite={6} mehrzeilig />
      </div></div>
      <div class="leiste">
        <button class="knopf gross">Speichern</button>
        {!istErste && <a class="knopf zweit" href="#/firmen">Abbrechen</a>}
      </div>
    </form>
  );
}
