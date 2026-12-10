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
  const [grund, setGrund] = useState('');

  useEffect(() => {
    if (!e) return;
    let weg = false;
    daten.archivDatei(e, 'pdf').then((x) => !weg && setPdf({ url: pdfUrl(x.bytes), bytes: x.bytes, unveraendert: x.unveraendert })).catch((err) => melde('fehler', err.message));
    if (e.commit) daten.gh.pruefStatus(e.commit).then((s) => !weg && setPruef(s));
    return () => { weg = true; };
  }, [nummer, version]);

  if (!e) return <div class="karte leer">Rechnung {nummer} nicht gefunden.</div>;
  const bezug = e.bezugNummer ? fd.index.rechnungen.find((x) => x.nummer === e.bezugNummer) : undefined;

  return (
    <>
      <div class="leiste">
        <h1 style="margin:0">{e.art === 'storno' ? 'Stornorechnung' : 'Rechnung'} {e.nummer}</h1>
        <StatusBadge e={e} />
        {e.bezahltAm && <span class="grau klein">bezahlt am {datum(e.bezahltAm)}</span>}
      </div>
      <div class="zwei">
        <div class="karte">
          <dl class="daten">
            <dt>Kunde</dt><dd><b>{e.kundeName}</b></dd>
            <dt>Rechnungsdatum</dt><dd>{datum(e.datum)}</dd>
            {e.faelligAm && <><dt>Überfällig ab</dt><dd>{datum(e.faelligAm)}</dd></>}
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
        </div>
        <div class="karte">
          <div style="display:flex;flex-direction:column;gap:10px">
            {e.art === 'rechnung' && <a class="knopf" href="#mail" onClick={(x) => { x.preventDefault(); document.getElementById('mail')?.scrollIntoView({ behavior: 'smooth' }); }}><Icon n="mail" groesse={18} /> Per E-Mail senden</a>}
            <button class="knopf zweit" disabled={!pdf} onClick={() => pdf && herunterladen(pdf.bytes, `${e.nummer}.pdf`, 'application/pdf')}>
              ZUGFeRD-PDF herunterladen <span class="klein" style="font-weight:400">(an Firmen)</span></button>
            <button class="knopf zweit" onClick={() => aktion('Lade XRechnung …', async () => {
              const x = await daten.archivDatei(e, 'xml');
              herunterladen(x.bytes, `${e.nummer}_xrechnung.xml`, 'application/xml');
            })}>XRechnung (XML) herunterladen <span class="klein" style="font-weight:400">(an Behörden)</span></button>
            {e.status === 'ausgestellt' && e.art === 'rechnung' && (
              <>
                <div class="leiste" style="margin:6px 0 0">
                  {e.bezahltAm ? (
                    <button class="knopf zweit" style="flex:1" onClick={() => aktion('Speichere …', () => daten.zahlung(e.nummer, null))}>Zahlung zurücksetzen</button>
                  ) : (
                    <>
                      <input type="date" value={zahlDatum} onInput={(x) => setZahlDatum((x.target as HTMLInputElement).value)} style="flex:1;width:auto" />
                      <button class="knopf zweit" onClick={() => aktion('Speichere Zahlung …', () => daten.zahlung(e.nummer, zahlDatum))}>Als bezahlt markieren</button>
                    </>
                  )}
                </div>
                <input type="text" placeholder="Grund für Storno (optional)" value={grund} onInput={(x) => setGrund((x.target as HTMLInputElement).value)} />
                <button class="knopf gefahr" onClick={async () => {
                  if (!confirm(`Rechnung ${e.nummer} stornieren?\n\nEs wird eine Stornorechnung mit eigener Nummer erzeugt, die diese Rechnung aufhebt.`)) return;
                  const st = await aktion('Erzeuge Stornorechnung …', () => daten.stornieren(e.nummer, grund));
                  if (st) { melde('ok', `Stornorechnung ${st.nummer} erstellt.`); gehe(`/rechnungen/${st.nummer}`); }
                }}>Stornieren</button>
              </>
            )}
          </div>
        </div>
      </div>
      <MahnKarte e={e} />
      <MailKarte e={e} />
      {pdf && <PdfVorschau bytes={pdf.bytes} dateiname={`${e.nummer}.pdf`} />}
    </>
  );
}

function fuelle(vorlage: string, w: Record<string, string>): string {
  return vorlage.replace(/\{(\w+)\}/g, (m, k) => w[k] ?? m);
}

function MailKarte({ e }: { e: IndexEintrag }) {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const m = fd.firma.mail;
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
        <p>Für diese Firma ist noch kein Postfach eingerichtet. <a href={`#/firmen/${fd.firma.id}`}>Jetzt unter Firma → E-Mail-Versand einrichten →</a></p>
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
            <span class="hilfe">Absender: {m.adresse} · Anhang: {e.nummer}.pdf{xml ? ` + ${e.nummer}_xrechnung.xml` : ''}{m.kopieAnMich ? ' · Kopie an dich' : ''}</span>
          </div>
        </form>
      )}
    </div>
  );
}
