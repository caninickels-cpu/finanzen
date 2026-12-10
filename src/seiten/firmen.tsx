import { useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import type { Firma, MailAnbieter, MailEinstellung } from '../kern/typen';
import { MAIL_VORLAGEN, STANDARD_BETREFF, STANDARD_TEXT } from '../kern/typen';
import { pruefeFirma } from '../kern/pruefung';
import { neueId } from '../speicher/daten';
import { Feld, pdfUrl } from '../ui';
import { Icon } from '../icons';
import { standardFussSpalten } from '../kern/pdf';

const FARBEN = ['#1f3a5f', '#3d3d3d', '#a85a49', '#5b7f56', '#7a5c8f', '#2f6f73', '#b7863b'];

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
              <a onClick={() => aktion('Lade Firma …', async () => { await daten.laden(f.id); gehe('/firma'); })}>auswählen</a> ·{' '}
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
  const [vorschau, setVorschau] = useState<string>();
  const altesLogo = vorhanden && daten.aktiv?.firma.id === vorhanden.id ? daten.aktiv.logo : undefined;
  const logoQuelle = logo === null ? undefined : logo ?? altesLogo;
  const logoUrl = useMemo(() => (logoQuelle ? URL.createObjectURL(new Blob([logoQuelle.bytes as BlobPart], { type: logoQuelle.typ === 'png' ? 'image/png' : 'image/jpeg' })) : undefined), [logoQuelle]);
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
      gehe(location.hash.startsWith('#/einstellungen') ? '/firma' : vorhanden ? '/firmen' : '/firma');
    }
  }

  return (
    <form onSubmit={speichern}>
      <div class="kopfzeile"><div>
        <h1>{istErste ? 'Willkommen' : neu ? 'Neue Firma' : 'Firma bearbeiten'}</h1>
        <p class="unter">{istErste ? 'Nur die Grunddaten – alles Weitere kannst du später jederzeit ergänzen. Die zweite Firma legst du danach genauso über die Startseite an.' : 'Diese Angaben stehen auf jeder Rechnung und in der E-Rechnung.'}</p>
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

      <div class="karte"><h2>Bankverbindung</h2><div class="raster">
        <Feld label="Bank" wert={f.bank} setze={s('bank')} breite={2} />
        <Feld label="IBAN" wert={f.iban} setze={s('iban')} breite={3} pflicht />
        <Feld label="BIC" wert={f.bic} setze={s('bic')} breite={1} />
      </div></div>

      <div class="karte"><h2>Briefkopf</h2>
        <p class="hilfe" style="margin-top:-6px">So sieht der obere Teil jeder Rechnung aus.</p>
        <div class="raster">
          <div class="feld s2">
            <label>Logo (PNG oder JPG)</label>
            <div class="logo-feld">
              {logoUrl ? <img src={logoUrl} alt="Logo" /> : <div class="logo-leer"><Icon n="bild" groesse={26} /></div>}
              <div style="display:flex;flex-direction:column;gap:6px">
                <label class="knopf zweit klein-knopf" style="cursor:pointer">{logoUrl ? 'Anderes Logo' : 'Logo hochladen'}
                  <input type="file" accept=".png,.jpg,.jpeg" style="display:none" onChange={async (e) => {
                    const datei = (e.target as HTMLInputElement).files?.[0];
                    if (!datei) return;
                    if (datei.size > 1_000_000) return melde('fehler', 'Logo bitte kleiner als 1 MB.');
                    setLogo({ bytes: new Uint8Array(await datei.arrayBuffer()), typ: /\.png$/i.test(datei.name) ? 'png' : 'jpg' });
                  }} /></label>
                {logoUrl && <a class="hilfe" onClick={() => setLogo(null)}>Logo entfernen</a>}
              </div>
            </div>
          </div>
          <Feld label="Kopfzeile (unter dem Logo, bis zu 3 Zeilen)" wert={f.kopfzeile} setze={s('kopfzeile')} breite={4} mehrzeilig platzhalter={'z. B. Fotografie · Bildbearbeitung\nwww.anna-mueller.de'} />
          <div class="feld s6"><label>Akzentfarbe (Überschrift & Tabellenkopf)</label>
            <div class="farben">
              {FARBEN.map((c) => <button type="button" class={`farbe ${(f.farbe ?? FARBEN[0]) === c ? 'aktiv' : ''}`} style={{ background: c }} onClick={() => setF({ ...f, farbe: c })} aria-label={c} />)}
              <input type="color" value={f.farbe ?? FARBEN[0]} onInput={(e) => setF({ ...f, farbe: (e.target as HTMLInputElement).value })} title="Eigene Farbe" />
            </div>
          </div>
        </div>
      </div>

      <div class="karte">
        <div class="leiste" style="margin:0"><h2 style="margin:0">Vorschau</h2>
          <div class="rechts"><button type="button" class="knopf zweit" onClick={async () => {
            const b = await aktion('Erzeuge Vorschau …', () => daten.musterPdf({ ...f, iban: f.iban.replace(/\s/g, '') }, logo === null ? undefined : logo ?? (vorhanden && daten.aktiv?.firma.id === vorhanden.id ? daten.aktiv.logo : undefined)));
            if (b) setVorschau(pdfUrl(b));
          }}><Icon n="auge" groesse={18} /> Muster-Rechnung anzeigen</button></div></div>
        {vorschau && <iframe class="vorschau" style="margin-top:16px;height:760px" src={vorschau} />}
      </div>
      <details class="mehr">
        <summary><Icon n="einstellungen" groesse={18} /> Weitere Einstellungen <span class="grau">(optional) – Fußzeile, Rechnungsnummern, E-Mail-Versand</span></summary>
      <div class="karte"><h2>Fußzeile</h2>
        <p class="hilfe" style="margin-top:-6px">Vier Spalten am unteren Rand jeder Rechnung. Leer lassen = automatisch aus Anschrift, Kontakt, Bank und Steuernummer.</p>
        <div class="raster" style="grid-template-columns:repeat(4,1fr)">
          {[0, 1, 2, 3].map((i) => (
            <div class="feld"><label>Spalte {i + 1}</label>
              <textarea style="min-height:96px;font-size:13px" value={f.fussSpalten?.[i] ?? ''} placeholder={standardFussSpalten(f)[i]}
                onInput={(e) => { const neu = [...(f.fussSpalten ?? ['', '', '', ''])]; neu[i] = (e.target as HTMLTextAreaElement).value; setF({ ...f, fussSpalten: neu }); }} /></div>
          ))}
        </div>
        <div class="leiste" style="margin:12px 0 0">
          <button type="button" class="knopf zweit klein-knopf" onClick={() => setF({ ...f, fussSpalten: standardFussSpalten(f) })}>Aus Firmendaten übernehmen und anpassen</button>
          {(f.fussSpalten ?? []).some((x) => x?.trim()) && <button type="button" class="knopf zweit klein-knopf" onClick={() => setF({ ...f, fussSpalten: undefined })}>Wieder automatisch</button>}
        </div>
      </div>

      <div class="karte"><h2>Rechnungen</h2><div class="raster">
        <Feld label="Präfix Rechnungsnummer" wert={f.praefix} setze={s('praefix')} hilfe={`ergibt ${f.praefix || 'RE'}-2026-0001`} />
        <Feld label="Zahlungsziel (Tage)" wert={f.zahlungszielTage} setze={s('zahlungszielTage')} typ="number" />
        <Feld label="Zusatztext unter jeder Rechnung (optional)" wert={f.fusstext} setze={s('fusstext')} breite={6} mehrzeilig />
      </div></div>

      <MailBereich f={f} setF={setF} />
      </details>
      <div class="leiste">
        <button class="knopf gross">Speichern</button>
        {!istErste && <a class="knopf zweit" href={location.hash.startsWith('#/einstellungen') ? '#/firma' : '#/firmen'}>Abbrechen</a>}
      </div>
    </form>
  );
}

const ANLEITUNG: Record<MailAnbieter, { link: string; schritte: string[] }> = {
  gmail: {
    link: 'https://myaccount.google.com/apppasswords',
    schritte: [
      'Voraussetzung: Bestätigung in zwei Schritten ist im Google-Konto aktiv.',
      'myaccount.google.com/apppasswords öffnen, Namen „Rechnungen“ eingeben, „Erstellen“.',
      'Das angezeigte 16-stellige Passwort kopieren (Leerzeichen sind egal).',
    ],
  },
  gmx: {
    link: 'https://www.gmx.net/mail/',
    schritte: [
      'In GMX anmelden → Einstellungen (Zahnrad) → „POP3/IMAP Abruf“.',
      'Häkchen bei „POP3 und IMAP Zugriff erlauben“ setzen und speichern.',
      'Als Passwort dient dein normales GMX-Passwort – oder, falls 2-Faktor aktiv ist, ein „Anwendungsspezifisches Passwort“ (Sicherheit → Zwei-Faktor-Authentifizierung).',
    ],
  },
  icloud: {
    link: 'https://account.apple.com/account/manage',
    schritte: [
      'account.apple.com öffnen → „Anmelden und Sicherheit“ → „App-spezifische Passwörter“.',
      '„+“ klicken, Namen „Rechnungen“ eingeben und das Passwort kopieren.',
      'Absender muss deine iCloud-Adresse (z. B. @icloud.com / @me.com) oder ein eingerichteter Alias sein.',
    ],
  },
  andere: { link: '', schritte: ['SMTP-Server und Port findest du in der Hilfe deines Anbieters (Stichwort „SMTP Postausgangsserver“).'] },
};

function MailBereich({ f, setF }: { f: Firma; setF: (f: Firma) => void }) {
  const { daten } = useApp();
  const m: MailEinstellung | undefined = f.mail;
  const setze = (x: Partial<MailEinstellung>) => setF({ ...f, mail: { ...(m as MailEinstellung), ...x } });
  const waehle = (a: MailAnbieter | '') => {
    if (!a) return setF({ ...f, mail: undefined });
    const v = MAIL_VORLAGEN[a];
    setF({ ...f, mail: { anbieter: a, adresse: m?.adresse || f.email, host: v.host, port: v.port, kennung: v.kennung, kopieAnMich: m?.kopieAnMich ?? true, betreff: m?.betreff || STANDARD_BETREFF, text: m?.text || STANDARD_TEXT } });
  };
  const secretLink = `https://github.com/${daten.gh.v.owner}/${daten.gh.v.repo}/settings/secrets/actions/new`;
  return (
    <div class="karte">
      <h2>E-Mail-Versand</h2>
      <p class="hilfe" style="margin-top:-4px">Damit du Rechnungen direkt aus der App mit Anhang verschicken kannst. Der Versand läuft über dein eigenes Postfach.</p>
      <div class="raster">
        <div class="feld s2"><label>Postfach</label>
          <select value={m?.anbieter ?? ''} onChange={(e) => waehle((e.target as HTMLSelectElement).value as MailAnbieter | '')}>
            <option value="">— nicht eingerichtet —</option>
            {(Object.keys(MAIL_VORLAGEN) as MailAnbieter[]).map((a) => <option value={a}>{MAIL_VORLAGEN[a].name}</option>)}
          </select></div>
        {m && <>
          <Feld label="E-Mail-Adresse (Absender & Anmeldung)" wert={m.adresse} setze={(v) => setze({ adresse: v.trim() })} typ="email" breite={4} />
          {m.anbieter === 'andere' && <>
            <Feld label="SMTP-Server" wert={m.host} setze={(v) => setze({ host: v.trim() })} breite={3} platzhalter="smtp.example.de" />
            <Feld label="Port" wert={m.port} setze={(v) => setze({ port: Number(v) || 587 })} typ="number" breite={1} hilfe="465 oder 587" />
            <Feld label="Kennung" wert={m.kennung} setze={(v) => setze({ kennung: v.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} breite={2} />
          </>}
          <label class="check s6"><input type="checkbox" checked={m.kopieAnMich} onChange={(e) => setze({ kopieAnMich: (e.target as HTMLInputElement).checked })} />
            <span>Kopie jeder Rechnungs-Mail an mich selbst (BCC) – so hast du sie auch in deinem Postfach</span></label>
          <Feld label="Betreff (Vorlage)" wert={m.betreff} setze={(v) => setze({ betreff: v })} breite={6} />
          <Feld label="Text (Vorlage)" wert={m.text} setze={(v) => setze({ text: v })} breite={6} mehrzeilig
            hilfe="Platzhalter: {nummer} {datum} {betrag} {faellig} {kunde} {firma} {absender}" />
          <div class="s6 meldung info" style="margin:0">
            <b>Einmalig einrichten – App-Passwort für {MAIL_VORLAGEN[m.anbieter].name}:</b>
            <ol style="margin:8px 0 0;padding-left:20px;line-height:1.7">
              {ANLEITUNG[m.anbieter].schritte.map((x) => <li>{x}</li>)}
              <li>Dann <a href={secretLink} target="_blank" rel="noopener">hier im Daten-Repository ein Secret anlegen</a>: Name <code>MAIL_PASSWORT_{m.kennung || '…'}</code>, als Wert das Passwort einfügen, „Add secret“.</li>
            </ol>
            <span class="klein">Das Passwort liegt nur verschlüsselt bei GitHub und wird nie in der App oder im Repository gespeichert.</span>
          </div>
        </>}
      </div>
    </div>
  );
}
