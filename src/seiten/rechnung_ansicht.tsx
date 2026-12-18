import { loginEmail, versandPostfach } from '../kern/absender';
import { PostfachHinweis } from './postfach';
import { kundeFuer } from '../speicher/daten';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { PdfVorschau } from '../pdfvorschau';
import { MahnKarte } from './mahnen';
import { euro } from '../kern/betraege';
import { heute } from '../speicher/daten';
import { datum, herunterladen, pdfUrl, StatusBadge } from '../ui';
import { Icon } from '../icons';
import { STANDARD_BETREFF, STANDARD_TEXT } from '../kern/typen';
import type { IndexEintrag } from '../speicher/daten';

export function RechnungAnsicht({ nummer }: { nummer: string }) {
  const { daten, aktion, gehe, melde, version } = useApp();
  const fd = daten.aktiv!;
  const e = fd.index.rechnungen.find((x) => x.nummer === nummer);
  const [pdf, setPdf] = useState<{ url: string; bytes: Uint8Array; unveraendert: boolean }>();
  const [pruef, setPruef] = useState<string>('unbekannt');
  const [zahlDatum, setZahlDatum] = useState(heute());
  const [menu, setMenu] = useState(false);
  const [datumWahl, setDatumWahl] = useState(false);
  const [mailOffen, setMailOffen] = useState(false);

  useEffect(() => {
    if (!e) return;
    let weg = false;
    daten.archivDatei(e, 'pdf').then((x) => !weg && setPdf({ url: pdfUrl(x.bytes), bytes: x.bytes, unveraendert: x.unveraendert })).catch((err) => melde('fehler', err.message));
    if (e.commit) daten.gh.pruefStatus(e.commit).then((s) => !weg && setPruef(s));
    return () => { weg = true; };
  }, [nummer, version]);

  if (!e) return <div class="karte leer">Rechnung {nummer} nicht gefunden.</div>;
  const bezug = e.bezugNummer ? fd.index.rechnungen.find((x) => x.nummer === e.bezugNummer) : undefined;
  const query = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const istOffen = e.art === 'rechnung' && e.status === 'ausgestellt' && !e.bezahltAm;
  // Storno einer bereits bezahlten Rechnung: die Rückzahlung muss als Erstattung erfasst werden (mindert die Einnahmen)
  const erstattungOffen = e.art === 'storno' && !!bezug?.bezahltAm && !e.bezahltAm;
  const ueberfaellig = istOffen && !!e.faelligAm && e.faelligAm < heute();
  const verschickt = fd.versand.some((v) => v.rechnung === e.nummer);
  const zeigeMahnung = (istOffen && (ueberfaellig || query.has('mahnen'))) || !!e.mahnungen?.length;
  const zeigeMail = e.art === 'rechnung' && (mailOffen || verschickt);

  const bezahlt = (d: string) => aktion('Speichere Zahlung …', () => daten.zahlung(e.nummer, d)).then(() => { setDatumWahl(false); melde('ok', `${e.nummer} als bezahlt markiert.`); });
  const zuMail = () => { setMailOffen(true); setMenu(false); setTimeout(() => document.getElementById('mail')?.scrollIntoView({ behavior: 'smooth' }), 50); };
  const zuMahnung = () => { setMenu(false); gehe(`/rechnungen/${e.nummer}?mahnen=1`); setTimeout(() => document.getElementById('mahnen')?.scrollIntoView({ behavior: 'smooth' }), 150); };
  const stornieren = async () => {
    setMenu(false);
    const grund = prompt(`Rechnung ${e.nummer} stornieren?\n\nEs wird eine Stornorechnung mit eigener Nummer erzeugt, die diese Rechnung aufhebt.\n\nGrund (optional):`, '');
    if (grund === null) return;
    const st = await aktion('Erzeuge Stornorechnung …', () => daten.stornieren(e.nummer, grund));
    if (st) { melde('ok', `Stornorechnung ${st.nummer} erstellt.`); gehe(`/rechnungen/${st.nummer}`); }
  };
  const pdfLaden = () => pdf && herunterladen(pdf.bytes, `${e.nummer}.pdf`, 'application/pdf');
  const xmlLaden = () => aktion('Lade XRechnung …', async () => {
    const x = await daten.archivDatei(e, 'xml');
    herunterladen(x.bytes, `${e.nummer}_xrechnung.xml`, 'application/xml');
  });

  return (
    <>
      <div class="kopfzeile">
        <div>
          <div class="leiste" style="margin:0;gap:10px"><h1 style="margin:0">{e.art === 'storno' ? 'Storno' : 'Rechnung'} {e.nummer}</h1><StatusBadge e={e} /></div>
          <p class="unter">{e.kundeName} · <b style="color:var(--text)">{euro(e.bruttoCent)}</b>
            {e.bezahltAm ? ` · bezahlt am ${datum(e.bezahltAm)}` : istOffen && e.faelligAm ? ` · fällig ${datum(e.faelligAm)}` : ''}</p>
        </div>
      </div>

      <div class="aktionsleiste">
        {istOffen && ueberfaellig && <button class="knopf" onClick={zuMahnung}><Icon n="uhr" groesse={18} /> {(e.mahnungen?.length ?? 0) ? 'Nächste Mahnung' : 'Zahlungserinnerung'}</button>}
        {istOffen && <button class={`knopf ${ueberfaellig ? 'zweit' : ''}`} onClick={() => bezahlt(heute())}><Icon n="haken" groesse={18} /> Bezahlt</button>}
        {erstattungOffen && <button class="knopf" onClick={() => setDatumWahl(true)}><Icon n="haken" groesse={18} /> Erstattung erfassen</button>}
        {e.art === 'rechnung' && !verschickt && <button class="knopf zweit" onClick={zuMail}><Icon n="mail" groesse={18} /> Senden</button>}
        <div class="menue-anker">
          <button class="knopf zweit rund" aria-label="Weitere Aktionen" onClick={() => setMenu(!menu)}><Icon n="mehrpunkte" groesse={20} stil="stroke-width:3" /></button>
          {menu && <>
            <div class="menue-schleier" onClick={() => setMenu(false)} />
            <div class="menue">
              <button disabled={!pdf} onClick={() => { setMenu(false); pdfLaden(); }}><Icon n="download" groesse={17} /> PDF herunterladen <span class="grau">für Firmen</span></button>
              <button onClick={() => { setMenu(false); xmlLaden(); }}><Icon n="download" groesse={17} /> XRechnung (XML) <span class="grau">für Behörden</span></button>
              {e.art === 'rechnung' && verschickt && <button onClick={zuMail}><Icon n="mail" groesse={17} /> Nochmal senden</button>}
              {istOffen && <button onClick={() => { setMenu(false); setDatumWahl(true); }}><Icon n="haken" groesse={17} /> Bezahlt an anderem Datum …</button>}
              {istOffen && !ueberfaellig && <button onClick={zuMahnung}><Icon n="uhr" groesse={17} /> Zahlungserinnerung</button>}
              {e.bezahltAm && e.status === 'ausgestellt' && <button onClick={() => { setMenu(false); aktion('Speichere …', () => daten.zahlung(e.nummer, null)); }}><Icon n="wiederholen" groesse={17} /> Zahlung zurücksetzen</button>}
              {e.art === 'rechnung' && e.status === 'ausgestellt' && <button class="rot" onClick={stornieren}><Icon n="kreuz" groesse={17} /> Stornieren</button>}
            </div>
          </>}
        </div>
      </div>
      {datumWahl && (
        <div class="karte leiste" style="align-items:center">
          <span>Bezahlt am</span>
          <input type="date" value={zahlDatum} onInput={(x) => setZahlDatum((x.target as HTMLInputElement).value)} style="width:auto" />
          <button class="knopf" onClick={() => bezahlt(zahlDatum)}>Speichern</button>
          <button class="knopf text" onClick={() => setDatumWahl(false)}>Abbrechen</button>
        </div>
      )}

      {zeigeMahnung && <MahnKarte key={location.hash} e={e} />}
      {zeigeMail && <MailKarte e={e} />}

      {pdf ? <PdfVorschau bytes={pdf.bytes} dateiname={`${e.nummer}.pdf`} /> : <div class="karte leer">Rechnung wird geladen …</div>}

      <details class="karte mehr-details">
        <summary><h2 style="margin:0">Details</h2><span class="grau klein">Archiv, E-Rechnung, Verlauf</span></summary>
        <dl class="daten" style="margin-top:14px">
          <dt>Kunde</dt><dd><b>{e.kundeName}</b></dd>
          <dt>Rechnungsdatum</dt><dd>{datum(e.datum)}</dd>
          {e.faelligAm && <><dt>Fällig</dt><dd>{datum(e.faelligAm)}</dd></>}
          <dt>Betrag</dt><dd><b>{euro(e.bruttoCent)}</b> <span class="grau klein">(netto {euro(e.nettoCent)})</span></dd>
          <dt>Ausgestellt</dt><dd>{new Date(e.ausgestelltAm).toLocaleString('de-DE')} von {e.ausgestelltVon}</dd>
          {bezug && <><dt>Storniert</dt><dd>Rechnung <a href={`#/rechnungen/${bezug.nummer}`}>{bezug.nummer}</a></dd></>}
          {e.stornoNummer && <><dt>Storno</dt><dd><a href={`#/rechnungen/${e.stornoNummer}`}>{e.stornoNummer}</a></dd></>}
          <dt>Archiv</dt><dd>{!pdf ? 'wird geladen …' : pdf.unveraendert
            ? <span class="status ok"><Icon n="haken" groesse={15} /> unverändert (SHA-256 geprüft)</span>
            : <span class="status fehler"><Icon n="kreuz" groesse={15} /> Archivdatei wurde verändert!</span>}</dd>
          <dt>E-Rechnung</dt><dd>{{
            ok: <span class="status ok"><Icon n="haken" groesse={15} /> offiziell geprüft (KoSIT-Validator + Mustang)</span>,
            fehler: <span class="status fehler"><Icon n="kreuz" groesse={15} /> offizielle Prüfung fehlgeschlagen – siehe GitHub Actions im Daten-Repository</span>,
            laeuft: <span class="grau">Prüfung läuft …</span>,
            unbekannt: <span class="grau">noch keine offizielle Prüfung</span>,
          }[pruef]}</dd>
        </dl>
      </details>
    </>
  );
}

function fuelle(vorlage: string, w: Record<string, string>): string {
  return vorlage.replace(/\{(\w+)\}/g, (m, k) => w[k] ?? m);
}

function MailKarte({ e }: { e: IndexEintrag }) {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const m = versandPostfach(fd.firma.mail, loginEmail());
  const kunde = kundeFuer(e, fd.kunden);
  const w = {
    nummer: e.nummer, datum: datum(e.datum), betrag: euro(e.bruttoCent), faellig: datum(e.faelligAm), kunde: e.kundeName,
    firma: fd.firma.name, absender: fd.firma.inhaber ? `${fd.firma.inhaber}\n${fd.firma.name}` : fd.firma.name,
  };
  const [an, setAn] = useState(kunde?.email ?? '');
  const [cc, setCc] = useState('');
  const [betreff, setBetreff] = useState(fuelle(m?.betreff || STANDARD_BETREFF, w));
  const [text, setText] = useState(fuelle(m?.text || STANDARD_TEXT, w));
  const [xml, setXml] = useState(!!kunde?.leitwegId);
  const verlauf = fd.versand.filter((v) => v.rechnung === e.nummer);
  const wartet = verlauf.some((v) => v.status === 'wartet');

  if (e.art !== 'rechnung') return null;
  return (
    <div class="karte" id="mail">
      <div class="leiste" style="margin-bottom:6px"><h2 style="margin:0">Per E-Mail senden</h2>
        {verlauf.length > 0 && <div class="rechts"><button class="knopf zweit" onClick={() => aktion('Aktualisiere …', () => daten.laden())}>Status aktualisieren</button></div>}
      </div>
      {verlauf.map((v) => (
        <div class={`meldung ${v.status === 'gesendet' ? 'ok' : v.status === 'fehler' ? 'fehler' : 'info'}`}>
          <Icon n={v.status === 'gesendet' ? 'haken' : v.status === 'fehler' ? 'kreuz' : 'uhr'} groesse={16} /> {v.status === 'gesendet' ? 'Gesendet' : v.status === 'fehler' ? 'Fehlgeschlagen' : 'Wird versendet (ca. 1 Minute) …'} an {v.an} · {new Date(v.zeit).toLocaleString('de-DE')}
          {v.fehler && <div class="klein">{v.fehler}</div>}
        </div>
      ))}
      {!m ? (
        <p>Melde dich mit deiner E-Mail-Adresse an – dann gehen die Rechnungen direkt von dieser Adresse raus. Oder <a href={`#/einstellungen`}>unter Firma → E-Mail-Versand ein Postfach eintragen →</a></p>
      ) : (
        <form onSubmit={async (x) => {
          x.preventDefault();
          if (!an.includes('@')) return melde('fehler', 'Bitte eine gültige Empfänger-Adresse eingeben.');
          const ok = await aktion('Gebe E-Mail in den Versand …', async () => { await daten.mailSenden(e.nummer, { an, cc, betreff, text, xml }); return true; });
          if (ok) melde('ok', 'Die E-Mail wird jetzt verschickt. In etwa einer Minute steht hier „Gesendet“.');
        }}>
          <div class="raster">
            <div class="feld s3"><label>An</label><input type="email" multiple value={an} onInput={(x) => setAn((x.target as HTMLInputElement).value)} required /></div>
            <div class="feld s3"><label>CC (optional)</label><input type="email" multiple value={cc} onInput={(x) => setCc((x.target as HTMLInputElement).value)} /></div>
            <div class="feld s6"><label>Betreff</label><input type="text" value={betreff} onInput={(x) => setBetreff((x.target as HTMLInputElement).value)} /></div>
            <div class="feld s6"><label>Nachricht</label><textarea style="min-height:220px" value={text} onInput={(x) => setText((x.target as HTMLTextAreaElement).value)} /></div>
            <label class="check s6"><input type="checkbox" checked={xml} onChange={(x) => setXml((x.target as HTMLInputElement).checked)} />
              <span>Zusätzlich XRechnung (XML) anhängen <span class="hilfe">– für Behörden; Firmen reicht das ZUGFeRD-PDF</span></span></label>
          </div>
          <div class="leiste" style="margin-top:14px">
            <button class="knopf gross" disabled={wartet}><Icon n="mail" groesse={18} /> Senden</button>
            <span class="hilfe">Absender: <b>{m.adresse}</b>{m.vomLogin ? ' (dein Login)' : ''} · Anhang: {e.nummer}.pdf{xml ? ` + ${e.nummer}_xrechnung.xml` : ''}{m.kopieAnMich ? ' · Kopie an dich' : ''}</span>
          </div>
          <PostfachHinweis m={m} />
        </form>
      )}
    </div>
  );
}
