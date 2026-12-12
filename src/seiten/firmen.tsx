import { useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import type { Firma, MailAnbieter, MailEinstellung } from '../kern/typen';
import { MAIL_VORLAGEN, STANDARD_BETREFF, STANDARD_TEXT } from '../kern/typen';
import { pruefeFirma } from '../kern/pruefung';
import { heute, neueId, plusTage } from '../speicher/daten';
import { NUMMER_FORMATE, STANDARD_FORMAT, format as nummernFormat, kreis, mitJahr, naechsteLfd, pruefeFormat, rechnungsnummer } from '../kern/nummer';
import { Feld, pdfUrl } from '../ui';
import { Icon } from '../icons';
import { PinEinstellung } from './sperre';
import { bankZuIban, ibanGueltig } from '../kern/bic';
import { PdfFenster } from '../pdfvorschau';
import { MAHNSTUFEN, mahnEinstellungen } from '../kern/mahnung';
import { ANGEBOT_EINLEITUNG, ANGEBOT_SCHLUSS } from './rechnung_editor';
import { euro, euroZuCent } from '../kern/betraege';
import { fuelle, PLATZHALTER, standardText, TEXT_TITEL, VORSCHLAEGE, type TextArt } from '../kern/texte';
import { fussHatSteuerangabe, standardAbsenderZeile, standardFussSpalten } from '../kern/pdf';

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
            <td class="grau">{rechnungsnummer(f, heute(), 1)}</td>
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

export const LEER: Firma = {
  id: '', name: '', inhaber: '', strasse: '', plz: '', ort: '', land: 'DE', telefon: '', email: '', web: '',
  steuernummer: '', ustIdNr: '', kleinunternehmer: false, bank: '', iban: '', bic: '', praefix: 'RE', zahlungszielTage: 14, fusstext: '',
};

/** Neue Firma nur mit Namen – alles Weitere später in den Firmendaten */
export function firmaVorlage(name: string, id: string): Firma {
  return { ...LEER, id, name, inhaber: name, praefix: name ? name.split(' ').map((w) => w[0]).join('').toUpperCase() : 'RE' };
}

type Reiter = 'daten' | 'briefpapier' | 'rechnungen' | 'mahnen' | 'mail';
type Bereich = 'logo' | 'kopf' | 'absender' | 'einleitung' | 'schluss' | 'fuss' | 'farbe';

const FUSS_TITEL = ['Firma & Anschrift', 'Kontakt', 'Bankverbindung', 'Steuer'];

export function FirmaFormular({ id, neu, start }: { id?: string; neu?: boolean; start?: Reiter }) {
  const { daten, aktion, gehe, melde } = useApp();
  const vorhanden = id ? daten.firmen.find((f) => f.id === id) : undefined;
  // Ungespeicherte Eingaben im Browser zwischenspeichern, damit nichts verloren geht
  const vorname = new URLSearchParams(location.hash.split('?')[1] ?? '').get('name') ?? '';
  const ENTWURF = `rechnungen.firmaEntwurf.${id ?? `neu-${vorname}`}`;
  const [f, setFRoh] = useState<Firma>(() => {
    try {
      const e = JSON.parse(localStorage.getItem(ENTWURF) ?? 'null');
      if (e && e.firma && (!vorhanden || e.firma.id === vorhanden.id)) return { ...LEER, ...(vorhanden ?? {}), ...e.firma };
    } catch { /* egal */ }
    return vorhanden ? { ...LEER, ...vorhanden } : { ...LEER, id: neueId(), name: vorname, inhaber: vorname, praefix: vorname ? vorname.split(' ').map((w) => w[0]).join('').toUpperCase() : 'RE' };
  });
  const [wiederhergestellt] = useState(() => !!localStorage.getItem(ENTWURF));
  const setF = (x: Firma | ((a: Firma) => Firma)) => setFRoh((alt) => {
    const neuF = typeof x === 'function' ? x(alt) : x;
    try { localStorage.setItem(ENTWURF, JSON.stringify({ firma: neuF, zeit: Date.now() })); } catch { /* voll */ }
    return neuF;
  });
  const [logo, setLogo] = useState<{ bytes: Uint8Array; typ: 'png' | 'jpg' } | null | undefined>(undefined);
  const altesLogo = vorhanden && daten.aktiv?.firma.id === vorhanden.id ? daten.aktiv.logo : undefined;
  const logoQuelle = logo === null ? undefined : logo ?? altesLogo;
  const logoUrl = useMemo(() => (logoQuelle ? URL.createObjectURL(new Blob([logoQuelle.bytes as BlobPart], { type: logoQuelle.typ === 'png' ? 'image/png' : 'image/jpeg' })) : undefined), [logoQuelle]);
  const [fehler, setFehler] = useState<string[]>([]);
  const [speicherFehler, setSpeicherFehler] = useState<string>();
  const [muster, setMuster] = useState<Uint8Array>();
  const [reiter, setReiter] = useState<Reiter>(start ?? 'daten');
  const [bereich, setBereich] = useState<Bereich | undefined>();
  const s = (k: keyof Firma) => (v: string) => setF({ ...f, [k]: k === 'zahlungszielTage' ? Number(v) || 0 : v });
  const istErste = daten.firmen.length === 0;
  const geaendert = !vorhanden || logo !== undefined || JSON.stringify({ ...LEER, ...vorhanden }) !== JSON.stringify(f);
  const zurueck = /^#\/(einstellungen|briefpapier)/.test(location.hash) || (vorhanden && daten.aktiv?.firma.id === vorhanden.id) ? '/firma' : '/';

  async function speichern(e: Event) {
    e.preventDefault();
    const x = { ...f, iban: f.iban.replace(/\s/g, '').toUpperCase(), ustIdNr: f.ustIdNr?.replace(/\s/g, '').toUpperCase() };
    if (x.fussSpalten && !x.fussSpalten.some((z) => z?.trim())) x.fussSpalten = undefined;
    // Fehlende Angaben blockieren das Speichern nicht – sie werden erst beim Ausstellen einer Rechnung gebraucht.
    // Nur echte Fehler (falsches Format, unvollständiger Mailversand) verhindern das Speichern.
    const fe = pruefeFirma(x).filter((m) => !/fehlt|unvollständig/.test(m) || m.startsWith('E-Mail-Versand'));
    if (!x.name.trim()) fe.unshift('Firmenname fehlt.');
    const fmtFehler = pruefeFormat(nummernFormat(x));
    if (fmtFehler) fe.push(`Rechnungsnummer: ${fmtFehler}`);
    if ((x.steuernummer?.trim() || x.ustIdNr?.trim()) && !fussHatSteuerangabe(x)) fe.push('Fußzeile: Die Steuernummer oder USt-IdNr. muss auf jeder Rechnung stehen – bitte in die Fußzeile (Spalte „Steuer“) schreiben.');
    setFehler(fe);
    if (fe.length) {
      // Zum Reiter springen, in dem etwas fehlt
      if (fe.some((x) => !/^(Fußzeile|Rechnungsnummer|E-Mail-Versand)/.test(x))) setReiter('daten');
      else if (fe.some((x) => x.startsWith('Fußzeile'))) setReiter('briefpapier');
      else if (fe.some((x) => x.startsWith('Rechnungsnummer'))) setReiter('rechnungen');
      else setReiter('mail');
      return window.scrollTo(0, 0);
    }
    setSpeicherFehler(undefined);
    let fehlerText: string | undefined;
    const ok = await aktion('Speichere Firma …', async () => {
      try { const akt = daten.firmen.find((y) => y.id === x.id); await daten.firmaSpeichern(akt ? { ...x, produkte: akt.produkte, sperre: akt.sperre } : x, logo); return true; } catch (err) { fehlerText = (err as Error).message; throw err; }
    });
    if (!ok) { setSpeicherFehler(fehlerText ?? 'Unbekannter Fehler'); window.scrollTo(0, 0); return; }
    localStorage.removeItem(ENTWURF);
    if (ok) {
      melde('ok', vorhanden ? 'Gespeichert. Bereits ausgestellte Rechnungen bleiben unverändert.' : `Firma „${x.name}“ angelegt.`);
      if (!vorhanden) gehe('/firma');
    }
  }

  const [ibanInfo, setIbanInfo] = useState<string | undefined>();
  const [autoBank, setAutoBank] = useState<{ bic: string; bank: string } | undefined>();
  async function ibanAendern(v: string) {
    // Automatisch eingetragene Bankdaten verwerfen, sobald sich die IBAN ändert
    setF((x) => (autoBank && x.bic === autoBank.bic ? { ...x, iban: v, bic: '', bank: '' } : { ...x, iban: v }));
    const roh = v.replace(/\s/g, '');
    if (roh.length < 15) return setIbanInfo(undefined);
    if (!ibanGueltig(roh)) return setIbanInfo(roh.length >= 22 ? 'Die IBAN stimmt nicht – bitte noch einmal prüfen (Prüfziffer passt nicht).' : undefined);
    try {
      const b = await bankZuIban(roh);
      if (b) {
        setF((x) => ({ ...x, bic: b.bic, bank: b.bank }));
        setAutoBank(b);
        setIbanInfo(`Erkannt: ${b.bank} · BIC ${b.bic}`);
      } else setIbanInfo(roh.startsWith('DE') ? 'IBAN gültig. Die Bank ist nicht im Verzeichnis – BIC bitte selbst eintragen.' : 'IBAN gültig. Bei ausländischen Konten BIC bitte selbst eintragen.');
    } catch { setIbanInfo('IBAN gültig. BIC konnte gerade nicht automatisch ermittelt werden.'); }
  }

  const fokus = (b: Bereich) => {
    setBereich(b);
    document.getElementById(`bereich-${b}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const eigeneFuss = f.fussSpalten !== undefined;

  return (
    <form onSubmit={speichern}>
      <div class="kopfzeile"><div>
        <h1>{neu ? (vorname ? `${vorname} einrichten` : 'Neue Firma') : 'Einstellungen'}</h1>
        <p class="unter">{neu ? 'Zuerst die Firmendaten, dann das Briefpapier. Alles Weitere lässt sich später jederzeit ändern.' : f.name}</p>
      </div></div>
      {fehler.length > 0 && <div class="meldung fehler"><b>Noch nicht gespeichert – bitte ergänzen:</b>{'\n'}{fehler.join('\n')}</div>}
      {speicherFehler && <div class="meldung fehler"><b>Speichern hat nicht geklappt.</b> Eure Eingaben sind nicht verloren – sie bleiben in diesem Browser erhalten. Bitte nochmal auf „Speichern“ tippen.{'\n'}Technische Meldung: {speicherFehler}</div>}
      {wiederhergestellt && !speicherFehler && <div class="meldung info">Eure zuletzt eingegebenen, noch nicht gespeicherten Daten wurden wiederhergestellt. <a onClick={() => { localStorage.removeItem(ENTWURF); location.reload(); }}>Verwerfen</a></div>}

      <div class="reiter">
        <button type="button" class={reiter === 'daten' ? 'aktiv' : ''} onClick={() => setReiter('daten')}><Icon n="firma" groesse={17} /> Firma</button>
        <button type="button" class={reiter === 'briefpapier' ? 'aktiv' : ''} onClick={() => setReiter('briefpapier')}><Icon n="blatt" groesse={17} /> Briefpapier</button>
        <button type="button" class={reiter === 'rechnungen' || reiter === 'mahnen' ? 'aktiv' : ''} onClick={() => setReiter('rechnungen')}><Icon n="rechnung" groesse={17} /> Rechnungen</button>
        <button type="button" class={reiter === 'mail' ? 'aktiv' : ''} onClick={() => setReiter('mail')}><Icon n="mail" groesse={17} /> E-Mail</button>
      </div>

      {reiter === 'daten' && <>
        {vorhanden && <PinEinstellung />}
        <div class="karte"><h2>Anschrift & Kontakt</h2><div class="raster">
          <Feld label="Firmenname" wert={f.name} setze={s('name')} breite={4} pflicht />
          <Feld label="Inhaber/in" wert={f.inhaber} setze={s('inhaber')} />
          <Feld label="Straße und Hausnr." wert={f.strasse} setze={s('strasse')} breite={3} pflicht />
          <Feld label="PLZ" wert={f.plz} setze={s('plz')} breite={1} pflicht />
          <Feld label="Ort" wert={f.ort} setze={s('ort')} pflicht />
          <Feld label="Telefon" wert={f.telefon} setze={s('telefon')} typ="tel" pflicht />
          <Feld label="E-Mail" wert={f.email} setze={s('email')} typ="email" pflicht />
          <Feld label="Webseite" wert={f.web} setze={s('web')} />
          <div class="s6 hilfe">Telefon und E-Mail sind Pflicht in der E-Rechnung.</div>
        </div></div>

        <div class="karte"><h2>Steuer</h2><div class="raster">
          <Feld label="Steuernummer" wert={f.steuernummer} setze={s('steuernummer')} breite={3} platzhalter="z. B. 30/123/45678" />
          <Feld label="USt-IdNr." wert={f.ustIdNr} setze={s('ustIdNr')} breite={3} platzhalter="DE123456789" />
          <div class="s6 hilfe">Mindestens eins von beiden ist Pflicht. Für Rechnungen an Firmen im EU-Ausland braucht ihr die USt-IdNr.</div>
          <label class="check s6">
            <input type="checkbox" checked={f.kleinunternehmer} onChange={(e) => setF({ ...f, kleinunternehmer: (e.target as HTMLInputElement).checked })} />
            <span><b>Kleinunternehmer nach § 19 UStG</b><br /><span class="hilfe">Nur ankreuzen, wenn ihr keine Umsatzsteuer berechnet. Bei normal umsatzsteuerpflichtigen Firmen frei lassen.</span></span>
          </label>
        </div></div>

        <div class="karte"><h2>Bankverbindung</h2><div class="raster">
          <Feld label="IBAN" wert={f.iban} setze={ibanAendern} breite={3} pflicht platzhalter="DE.. .... .... .... .... .."
            hilfe={ibanInfo} />
          <Feld label="BIC" wert={f.bic} setze={s('bic')} breite={1} platzhalter="automatisch" />
          <Feld label="Bank" wert={f.bank} setze={s('bank')} breite={2} platzhalter="automatisch" />
        </div></div>
        <div class="leiste"><button type="button" class="knopf zweit" onClick={() => { setReiter('briefpapier'); window.scrollTo(0, 0); }}>Weiter zum Briefpapier <Icon n="pfeil" groesse={16} /></button></div>
      </>}

      {reiter === 'briefpapier' && (
        <div class="brief-layout">
          <div>
            <p class="hilfe" style="margin:0 0 14px">Rechts siehst du euer Briefpapier. Klicke auf einen Bereich im Blatt, um ihn zu bearbeiten – Änderungen erscheinen sofort.</p>

            <div id="bereich-logo" class={`karte bereich ${bereich === 'logo' ? 'aktiv' : ''}`} onFocusIn={() => setBereich('logo')}>
              <h2><span class="nr">1</span> Logo</h2>
              <div class="logo-feld">
                {logoUrl ? <img src={logoUrl} alt="Logo" /> : <div class="logo-leer"><Icon n="bild" groesse={26} /></div>}
                <div style="display:flex;flex-direction:column;gap:6px">
                  <label class="knopf zweit klein-knopf" style="cursor:pointer">{logoUrl ? 'Anderes Logo wählen' : 'Logo hochladen'}
                    <input type="file" accept=".png,.jpg,.jpeg" style="display:none" onChange={async (e) => {
                      const datei = (e.target as HTMLInputElement).files?.[0];
                      if (!datei) return;
                      if (datei.size > 1_000_000) return melde('fehler', 'Logo bitte kleiner als 1 MB.');
                      setLogo({ bytes: new Uint8Array(await datei.arrayBuffer()), typ: /\.png$/i.test(datei.name) ? 'png' : 'jpg' });
                    }} /></label>
                  {logoUrl && <a class="hilfe" onClick={() => setLogo(null)}>Logo entfernen</a>}
                  <span class="hilfe">PNG oder JPG. Ohne Logo steht oben rechts der Firmenname.</span>
                </div>
              </div>
            </div>

            <div id="bereich-kopf" class={`karte bereich ${bereich === 'kopf' ? 'aktiv' : ''}`} onFocusIn={() => setBereich('kopf')}>
              <h2><span class="nr">2</span> Kopfzeile oben rechts</h2>
              <Feld label="Text unter dem Logo (bis zu 3 Zeilen)" wert={f.kopfzeile} setze={s('kopfzeile')} breite={6} mehrzeilig
                platzhalter={'z. B. Fotografie · Bildbearbeitung\nwww.beispiel.de'} hilfe="Optional – z. B. euer Slogan, die Webseite oder Telefonnummer." />
            </div>

            <div id="bereich-absender" class={`karte bereich ${bereich === 'absender' ? 'aktiv' : ''}`} onFocusIn={() => setBereich('absender')}>
              <h2><span class="nr">3</span> Absenderzeile</h2>
              <Feld label="Kleine Zeile über der Anschrift des Kunden" wert={f.absenderZeile} setze={s('absenderZeile')} breite={6}
                platzhalter={standardAbsenderZeile(f)} hilfe="Erscheint im Fenster des Briefumschlags. Leer lassen = automatisch aus eurer Anschrift." />
            </div>

            <div id="bereich-einleitung" class={`karte bereich ${bereich === 'einleitung' ? 'aktiv' : ''}`} onFocusIn={() => setBereich('einleitung')}>
              <h2><span class="nr">4</span> Text über den Positionen</h2>
              <TextStandard f={f} setF={setF} art="einleitung" hilfe="Steht direkt unter „Rechnung“, vor der Positionstabelle." />
            </div>

            <div id="bereich-schluss" class={`karte bereich ${bereich === 'schluss' ? 'aktiv' : ''}`} onFocusIn={() => setBereich('schluss')}>
              <h2><span class="nr">5</span> Schlusstext</h2>
              <TextStandard f={f} setF={setF} art="schluss" hilfe="Steht unter dem Gesamtbetrag – hier schreibt ihr selbst, wann und wie bezahlt werden soll, z. B. „innerhalb von 14 Tagen“ oder „sofort nach Erhalt“." />
            </div>

            <div id="bereich-fuss" class={`karte bereich ${bereich === 'fuss' ? 'aktiv' : ''}`} onFocusIn={() => setBereich('fuss')}>
              <h2><span class="nr">6</span> Fußzeile</h2>
              <div class="wahl">
                <label class="check"><input type="radio" name="fuss" checked={!eigeneFuss} onChange={() => setF({ ...f, fussSpalten: undefined })} />
                  <span><b>Automatisch</b><br /><span class="hilfe">Aus Firmendaten, Bank und Steuernummer – immer aktuell.</span></span></label>
                <label class="check"><input type="radio" name="fuss" checked={eigeneFuss} onChange={() => setF({ ...f, fussSpalten: standardFussSpalten(f) })} />
                  <span><b>Selbst gestalten</b><br /><span class="hilfe">Startet mit den automatischen Angaben, die du dann frei ändern kannst.</span></span></label>
              </div>
              <div class="fuss-spalten">
                {[0, 1, 2, 3].map((i) => (
                  <div class="feld"><label>Spalte {i + 1} · {FUSS_TITEL[i]}</label>
                    {eigeneFuss
                      ? <textarea rows={5} value={f.fussSpalten?.[i] ?? ''} placeholder="(leer)"
                          onInput={(e) => { const n = [...(f.fussSpalten ?? ['', '', '', ''])]; n[i] = (e.target as HTMLTextAreaElement).value; setF({ ...f, fussSpalten: n }); }} />
                      : <div class="fuss-auto">{standardFussSpalten(f)[i] || <span class="grau">(leer)</span>}</div>}
                  </div>
                ))}
              </div>
              <p class="hilfe" style="margin:10px 0 0">Pro Spalte bis zu 5 Zeilen. Die Steuernummer oder USt-IdNr. muss auf jeder Rechnung stehen.</p>
              {!fussHatSteuerangabe(f) && <div class="meldung warn mit-icon" style="margin:10px 0 0"><Icon n="hinweis" groesse={16} /> In der Fußzeile fehlt die Steuernummer bzw. USt-IdNr.</div>}
            </div>

            <div id="bereich-farbe" class={`karte bereich ${bereich === 'farbe' ? 'aktiv' : ''}`} onFocusIn={() => setBereich('farbe')}>
              <h2><span class="nr">7</span> Farbe</h2>
              <p class="hilfe" style="margin:-4px 0 10px">Für den Titel „Rechnung“ und den Kopf der Positionstabelle.</p>
              <div class="farben">
                {FARBEN.map((c) => <button type="button" class={`farbe ${(f.farbe ?? FARBEN[0]) === c ? 'aktiv' : ''}`} style={{ background: c }} onClick={() => { setBereich('farbe'); setF({ ...f, farbe: c }); }} aria-label={c} />)}
                <input type="color" value={f.farbe ?? FARBEN[0]} onInput={(e) => setF({ ...f, farbe: (e.target as HTMLInputElement).value })} title="Eigene Farbe" />
              </div>
            </div>

            {(f.textBausteine ?? []).length > 0 && <div class="karte">
              <h2>Eigene Textvorschläge</h2>
              <p class="hilfe" style="margin:-4px 0 10px">In Rechnungen unter „Vorschläge“ gemerkte Texte.</p>
              <table class="liste"><tbody>
                {(f.textBausteine ?? []).map((b, i) => (
                  <tr><td class="grau" style="width:150px">{TEXT_TITEL[b.art]}</td><td style="white-space:pre-line">{b.text}</td>
                    <td class="r"><button type="button" class="weg" title="Löschen" onClick={() => setF({ ...f, textBausteine: f.textBausteine!.filter((_, j) => j !== i) })}><Icon n="papierkorb" groesse={16} /></button></td></tr>
                ))}
              </tbody></table>
            </div>}
          </div>

          <div class="brief-rechts">
            <BriefVorschau f={f} logoUrl={logoUrl} aktiv={bereich} waehle={fokus} />
            <button type="button" class="knopf zweit" style="margin-top:12px;width:100%;justify-content:center" onClick={async () => {
              const b = await aktion('Erzeuge Muster-PDF …', () => daten.musterPdf({ ...f, iban: f.iban.replace(/\s/g, '') }, logoQuelle));
              if (b) setMuster(b);
            }}><Icon n="auge" groesse={18} /> Als echtes PDF ansehen</button>
            {muster && <PdfFenster bytes={muster} schliessen={() => setMuster(undefined)} dateiname="Muster-Rechnung.pdf" />}
          </div>
        </div>
      )}

      {(reiter === 'rechnungen' || reiter === 'mahnen') && <NummernBereich f={f} setF={setF} nummernkreis={vorhanden && daten.aktiv?.firma.id === vorhanden.id ? daten.aktiv.index.nummernkreis : {}} />}

      {(reiter === 'rechnungen' || reiter === 'mahnen') && <MahnBereich f={f} setF={setF} />}

      {reiter === 'mail' && <MailBereich f={f} setF={setF} />}

      <div class={`speicherleiste ${geaendert ? 'an' : ''}`}>
        <span class="grau">{neu ? 'Neue Firma' : 'Ungespeicherte Änderungen'}</span>
        <a class="knopf text" onClick={() => { localStorage.removeItem(ENTWURF); if (vorhanden) location.reload(); else gehe(zurueck); }}>Verwerfen</a>
        <button class="knopf">Speichern</button>
      </div>
    </form>
  );
}

/** Live-Vorschau des Briefbogens (HTML, maßstabsgetreu zum PDF). */
function BriefVorschau({ f, logoUrl, aktiv, waehle }: { f: Firma; logoUrl?: string; aktiv?: Bereich; waehle: (b: Bereich) => void }) {
  const farbe = f.farbe ?? FARBEN[0];
  const eigene = (f.fussSpalten ?? []).some((x) => x?.trim());
  const spalten = eigene ? [0, 1, 2, 3].map((i) => f.fussSpalten?.[i] ?? '') : standardFussSpalten(f);
  const kopf = (f.kopfzeile ?? '').split(/\r?\n/).filter(Boolean).slice(0, 3);
  const zone = (b: Bereich, nr: number, stil: Record<string, string>, inhalt: preact.ComponentChildren) => (
    <div class={`zone ${aktiv === b ? 'aktiv' : ''}`} style={stil} onClick={() => waehle(b)} title="Zum Bearbeiten klicken">
      <span class="zone-nr">{nr}</span>{inhalt}
    </div>
  );
  return (
    <div class="blatt" aria-label="Vorschau Briefpapier">
      {zone('logo', 1, { top: 'calc(var(--mm)*10)', right: 'calc(var(--mm)*18)', width: 'calc(var(--mm)*66)', minHeight: 'calc(var(--mm)*12)' },
        logoUrl
          ? <img src={logoUrl} style="max-width:calc(var(--mm)*60);max-height:calc(var(--mm)*22);display:block;margin-left:auto" />
          : <div style={{ textAlign: 'right', fontWeight: 600, color: farbe, fontSize: 'calc(var(--mm)*4.9)', paddingTop: 'calc(var(--mm)*5)' }}>{f.name || 'Firmenname'}</div>)}
      {zone('kopf', 2, { top: logoUrl ? 'calc(var(--mm)*34)' : 'calc(var(--mm)*24)', right: 'calc(var(--mm)*18)', width: 'calc(var(--mm)*66)', minHeight: 'calc(var(--mm)*6)', textAlign: 'right', fontSize: 'calc(var(--mm)*2.8)', color: '#666', lineHeight: '1.35' },
        kopf.length ? kopf.map((z) => <div>{z}</div>) : <div class="leerhinweis">Kopfzeile (optional)</div>)}
      {zone('absender', 3, { top: 'calc(var(--mm)*45)', left: 'calc(var(--mm)*23)', width: 'calc(var(--mm)*89)', fontSize: 'calc(var(--mm)*2.45)', color: '#666', borderBottom: '1px solid #999', whiteSpace: 'nowrap', overflow: 'hidden' },
        standardAbsenderZeile(f, true) || 'Absenderzeile')}
      <div class="platzhalter" style="top:calc(var(--mm)*53);left:calc(var(--mm)*25);width:calc(var(--mm)*60)">
        <div>Kunde GmbH</div><div>Musterstraße 1</div><div>12345 Musterstadt</div>
      </div>
      <div class="platzhalter klein" style="top:calc(var(--mm)*53);left:calc(var(--mm)*122);width:calc(var(--mm)*68)">
        <div><span>Rechnungsnr.</span><b>{rechnungsnummer(f, heute(), 1)}</b></div><div><span>Rechnungsdatum</span><b>{heute().split('-').reverse().join('.')}</b></div><div><span>Leistungsdatum</span><b>{heute().split('-').reverse().join('.')}</b></div>
      </div>
      {zone('einleitung', 4, { top: 'calc(var(--mm)*90)', left: 'calc(var(--mm)*23)', width: 'calc(var(--mm)*169)', fontSize: 'calc(var(--mm)*3.2)', color: '#333', lineHeight: '1.35' },
        <>
          <div style={{ color: farbe, fontWeight: 600, fontSize: 'calc(var(--mm)*5.3)', marginBottom: 'calc(var(--mm)*2)' }}>Rechnung</div>
          {standardText(f, 'einleitung') ? standardText(f, 'einleitung').split(/\r?\n/).slice(0, 3).map((z) => <div>{z.replace(/\{kunde\}/g, 'Kunde GmbH')}</div>) : <div class="leerhinweis">Text über den Positionen (optional)</div>}
        </>)}
      {zone('farbe', 7, { top: 'calc(var(--mm)*115)', left: 'calc(var(--mm)*23)', width: 'calc(var(--mm)*169)' },
        <>
          <div style={{ background: farbe, height: 'calc(var(--mm)*6)', borderRadius: '1px' }} />
          {[0, 1].map(() => <div class="zeile-grau" />)}
          <div class="summe-grau" />
        </>)}
      {zone('schluss', 5, { top: 'calc(var(--mm)*148)', left: 'calc(var(--mm)*23)', width: 'calc(var(--mm)*169)', fontSize: 'calc(var(--mm)*3.2)', color: '#333', lineHeight: '1.35' },
        standardText(f, 'schluss') ? <div style="white-space:pre-line">{fuelle(standardText(f, 'schluss'), { r: { id: '', art: 'rechnung', status: 'entwurf', datum: heute(), kundeId: '', positionen: [] }, firma: f, bruttoCent: 0 })}</div> : <div class="leerhinweis">Schlusstext (optional)</div>)}
      {zone('fuss', 6, { bottom: 'calc(var(--mm)*8)', left: 'calc(var(--mm)*23)', width: 'calc(var(--mm)*169)', borderTop: '1px solid #ddd', paddingTop: 'calc(var(--mm)*2)' },
        <div style="display:grid;grid-template-columns:24fr 21fr 33fr 22fr;gap:calc(var(--mm)*1)">
          {spalten.map((sp) => <div style="font-size:calc(var(--mm)*2.3);color:#666;line-height:1.4;white-space:pre-line;overflow:hidden">{sp.split(/\r?\n/).slice(0, 5).join('\n')}</div>)}
        </div>)}
    </div>
  );
}

function TextStandard({ f, setF, art, hilfe }: { f: Firma; setF: (f: Firma) => void; art: TextArt; hilfe: string }) {
  const wert = standardText(f, art);
  const setze = (t: string) => setF({ ...f, texte: { ...(f.texte ?? {}), [art]: t } });
  const beispiel = fuelle(wert, { r: { id: '', art: 'rechnung', status: 'entwurf', datum: heute(), faelligAm: plusTage(heute(), f.zahlungszielTage ?? 14), kundeId: '', positionen: [], nummer: rechnungsnummer(f, heute(), 1) }, firma: f, kunde: { name: 'Café Lindenblatt' } as any, bruttoCent: 59500 });
  return (
    <div class="feld">
      <label>Standardtext (in jeder Rechnung änderbar · leer = weglassen)</label>
      <textarea rows={Math.min(10, Math.max(3, wert.split("\n").length + 1))} value={wert} onInput={(e) => setze((e.target as HTMLTextAreaElement).value)} />
      <div class="vorschlag-chips">{VORSCHLAEGE[art].map((t) => <button type="button" class={t === wert ? 'aktiv' : ''} onClick={() => setze(t)}>{t.split('\n')[0].replace(/\{[a-z]+\}/g, '…').slice(0, 52)}{t.length > 52 ? ' …' : ''}</button>)}</div>
      {wert.includes('{') && <span class="hilfe">So erscheint es z. B.: „{beispiel}“</span>}
      <span class="hilfe">{hilfe} Platzhalter: {PLATZHALTER.map(([p]) => p).join(' ')}</span>
    </div>
  );
}

function MahnBereich({ f, setF }: { f: Firma; setF: (f: Firma) => void }) {
  const me = mahnEinstellungen(f);
  const setM = (x: Partial<NonNullable<Firma['mahnwesen']>>) => setF({ ...f, mahnwesen: { ...(f.mahnwesen ?? {}), ...x } });
  return (
    <>
      <div class="karte">
        <h2>Angebote</h2>
        <div class="raster">
          <Feld label="Kürzel für Angebotsnummern" wert={f.angebotPraefix ?? 'AN'} setze={(v) => setF({ ...f, angebotPraefix: v.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || undefined })} breite={2}
            hilfe={`z. B. ${rechnungsnummer({ ...f, praefix: f.angebotPraefix || 'AN' }, heute(), 1)} – gleicher Aufbau wie die Rechnungsnummer, eigene Zählung.`} />
          <div class="feld s6"><label>Standardtext über den Positionen</label>
            <textarea rows={2} value={f.texte?.angebotEinleitung ?? ANGEBOT_EINLEITUNG} onInput={(e) => setF({ ...f, texte: { ...(f.texte ?? {}), angebotEinleitung: (e.target as HTMLTextAreaElement).value } })} /></div>
          <div class="feld s6"><label>Standard-Schlusstext</label>
            <textarea rows={4} value={f.texte?.angebotSchluss ?? ANGEBOT_SCHLUSS} onInput={(e) => setF({ ...f, texte: { ...(f.texte ?? {}), angebotSchluss: (e.target as HTMLTextAreaElement).value } })} />
            <span class="hilfe">{'{gueltig}'} wird durch das „Gültig bis“-Datum ersetzt.</span></div>
        </div>
      </div>
      <div class="karte">
        <h2>Zahlungserinnerung & Mahnungen</h2>
        <p class="hilfe" style="margin:-4px 0 14px">So läuft es: Ist eine Rechnung nach der eingestellten Zeit (Reiter „Rechnungsnummern“: {me.ueberfaelligNachTagen} Tage) nicht bezahlt, erscheint sie in der Übersicht mit „Zahlungserinnerung erstellen“. Ist deren Frist abgelaufen, schlägt die App die nächste Mahnstufe vor.</p>
        <div class="raster">
          <Feld label="Neue Zahlungsfrist je Schreiben (Tage)" wert={me.fristTage} setze={(v) => setM({ fristTage: Math.max(1, Number(v) || 7) })} typ="number" breite={3} />
        </div>
        {MAHNSTUFEN.map((titel, i) => (
          <div class="mahn-stufe">
            <div class="mahn-stufe-kopf"><b>{titel}</b>
              <label class="ziel-eigen">Gebühr <input type="text" inputMode="decimal" style="width:80px" value={euro(me.gebuehrenCent[i], false)}
                onChange={(e) => { const g = [...me.gebuehrenCent]; try { g[i] = euroZuCent((e.target as HTMLInputElement).value || '0'); } catch { /* egal */ } setM({ gebuehrenCent: g }); }} /> €</label></div>
            <textarea rows={5} value={me.texte[i]} onInput={(e) => { const t = [...me.texte]; t[i] = (e.target as HTMLTextAreaElement).value; setM({ texte: t }); }} />
          </div>
        ))}
        <div class="feld" style="margin-top:12px"><label>Schluss (alle Stufen)</label>
          <textarea rows={2} value={me.schluss} onInput={(e) => setM({ schluss: (e.target as HTMLTextAreaElement).value })} /></div>
        <p class="hilfe" style="margin:10px 0 0">Platzhalter: {'{frist}'} · {'{offen}'} · {'{gebuehr}'} · {'{nummer}'} · {'{rechnungsdatum}'} · {'{kunde}'} · {'{inhaber}'}. Mahngebühren dürfen nur tatsächliche Kosten abdecken (Porto, Material) – Pauschalen über ca. 2,50–5 € werden von Gerichten oft gekürzt.</p>
      </div>
    </>
  );
}

function NummernBereich({ f, setF, nummernkreis }: { f: Firma; setF: (f: Firma) => void; nummernkreis: Record<string, number> }) {
  const d = heute();
  const jahr = Number(d.slice(0, 4));
  const fmt = nummernFormat(f);
  const eigenes = !NUMMER_FORMATE.some((x) => x.wert === fmt);
  const [eigenesAn, setEigenesAn] = useState(eigenes);
  const k = kreis(f, d);
  const vergeben = nummernkreis[k] ?? 0;
  const naechste = naechsteLfd(f, nummernkreis, d);
  const fmtFehler = pruefeFormat(fmt);
  const beispiel = (datum: string, lfd: number) => (fmtFehler ? '—' : rechnungsnummer(f, datum, lfd));
  const startWert = f.startNummern?.[k];
  const setStart = (v: string) => {
    const n = parseInt(v, 10);
    const sn = { ...(f.startNummern ?? {}) };
    if (!v.trim() || !n || n < 1) delete sn[k]; else sn[k] = n;
    setF({ ...f, startNummern: Object.keys(sn).length ? sn : undefined });
  };
  return (
    <>
      <div class="karte">
        <h2>So sehen eure Rechnungsnummern aus</h2>
        <p class="hilfe" style="margin:-4px 0 16px">Die Nummer vergibt die App beim Ausstellen automatisch – fortlaufend, ohne Lücken und ohne doppelte Nummern (§ 14 UStG). Ihr müsst nichts eintippen.</p>
        <div class="nummer-vorschau">
          <div><span>Nächste Rechnung</span><b>{beispiel(d, naechste)}</b></div>
          <div><span>Danach</span><b>{beispiel(d, naechste + 1)}</b></div>
          <div><span>{mitJahr(fmt) ? `Erste Rechnung ${jahr + 1}` : `Im Jahr ${jahr + 1}`}</span><b>{beispiel(`${jahr + 1}-01-02`, mitJahr(fmt) ? (f.startNummern?.[String(jahr + 1)] ?? 1) : naechste + 2)}</b></div>
        </div>
        <p class="hilfe" style="margin:12px 0 0">{mitJahr(fmt)
          ? `Mit Jahr in der Nummer beginnt die Zählung am 1. Januar automatisch wieder bei ${'1'.padStart(f.nummerStellen ?? 4, '0')}. Maßgeblich ist das Rechnungsdatum.`
          : 'Ohne Jahr zählt die Nummer über alle Jahre durchgehend weiter.'}</p>
      </div>

      <div class="karte">
        <h2>Aufbau</h2>
        <div class="raster">
          <Feld label="Kürzel" wert={f.praefix} setze={(v) => setF({ ...f, praefix: v.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} breite={2} platzhalter="RE" hilfe="z. B. RE, CN, DN" />
          <div class="feld s2"><label>Stellen der laufenden Nummer</label>
            <select value={String(f.nummerStellen ?? 4)} onChange={(e) => setF({ ...f, nummerStellen: Number((e.target as HTMLSelectElement).value) })}>
              {[3, 4, 5].map((n) => <option value={String(n)}>{n} Stellen ({'1'.padStart(n, '0')})</option>)}
            </select></div>
        </div>
        <div class="format-wahl">
          {NUMMER_FORMATE.map((x) => (
            <button type="button" class={`steuerfall ${!eigenesAn && fmt === x.wert ? 'aktiv' : ''}`} onClick={() => { setEigenesAn(false); setF({ ...f, nummernFormat: x.wert === STANDARD_FORMAT ? undefined : x.wert }); }}>
              <b>{rechnungsnummer({ ...f, nummernFormat: x.wert }, d, naechsteLfd({ ...f, nummernFormat: x.wert }, nummernkreis, d))}</b><span>{x.titel}</span>
            </button>
          ))}
          <button type="button" class={`steuerfall ${eigenesAn ? 'aktiv' : ''}`} onClick={() => setEigenesAn(true)}><b>Eigenes Format</b><span>frei zusammenstellen</span></button>
        </div>
        {vergeben > 0 && <p class="hilfe" style="margin:12px 0 0">Hinweis: {mitJahr(fmt) ? `${jahr} ` : ''}wurden schon Rechnungen ausgestellt. Ein geänderter Aufbau gilt ab der nächsten Rechnung, die Zählung läuft weiter. Am saubersten ist eine Änderung zum Jahreswechsel.</p>}
        {eigenesAn && <div class="raster" style="margin-top:14px">
          <Feld label="Eigenes Format" wert={f.nummernFormat ?? fmt} setze={(v) => setF({ ...f, nummernFormat: v.trim() || undefined })} breite={3}
            hilfe="Platzhalter: {KZ} Kürzel · {JJJJ} Jahr · {JJ} Jahr kurz · {MM} Monat · {NR} laufende Nummer" />
          {fmtFehler && <div class="s3 meldung fehler" style="margin:24px 0 0">{fmtFehler}</div>}
        </div>}
      </div>

      <div class="karte"><h2>Offene Rechnungen</h2><div class="raster">
        <Feld label="Als überfällig markieren nach … Tagen" wert={f.zahlungszielTage} setze={(v) => setF({ ...f, zahlungszielTage: Math.max(0, Number(v) || 0) })} typ="number" breite={3}
          hilfe="Nur für eure Übersicht offener Rechnungen – auf der Rechnung steht, was ihr im Schlusstext schreibt." />
      </div></div>

      <div class="karte">
        <h2>Umstieg von einem anderen Programm</h2>
        <p class="hilfe" style="margin:-4px 0 14px">Habt ihr {mitJahr(fmt) ? `${jahr} ` : ''}schon Rechnungen mit Lexware, WISO o. Ä. geschrieben? Dann tragt hier ein, mit welcher Nummer es weitergehen soll – so gibt es keine doppelten Nummern.</p>
        <div class="raster">
          <Feld label={mitJahr(fmt) ? `Erste laufende Nummer ${jahr} in dieser App` : 'Erste laufende Nummer in dieser App'} wert={startWert ?? ''} setze={setStart} typ="number" breite={3}
            platzhalter={String(vergeben + 1)} hilfe={vergeben ? `In dieser App wurden ${mitJahr(fmt) ? `${jahr} ` : ''}bereits ${vergeben} Nummer(n) vergeben – kleinere Werte werden ignoriert.` : 'Leer lassen = beginnt bei 1.'} />
        </div>
        {startWert && startWert > vergeben + 1 && <p class="hilfe" style="margin:8px 0 0">Nächste Rechnung wird <b>{beispiel(d, naechste)}</b>.</p>}
      </div>


    </>
  );
}

export const ANLEITUNG: Record<MailAnbieter, { link: string; schritte: string[] }> = {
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
