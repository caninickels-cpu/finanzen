import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro } from '../kern/betraege';
import { heute } from '../speicher/daten';
import { datum, herunterladen, pdfUrl, StatusBadge } from '../ui';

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
            {e.faelligAm && <><dt>Fällig am</dt><dd>{datum(e.faelligAm)}</dd></>}
            <dt>Betrag</dt><dd><b>{euro(e.bruttoCent)}</b> <span class="grau klein">(netto {euro(e.nettoCent)})</span></dd>
            <dt>Ausgestellt</dt><dd>{new Date(e.ausgestelltAm).toLocaleString('de-DE')} von {e.ausgestelltVon}</dd>
            {bezug && <><dt>Storniert</dt><dd>Rechnung <a href={`#/rechnungen/${bezug.nummer}`}>{bezug.nummer}</a></dd></>}
            {e.stornoNummer && <><dt>Storno</dt><dd><a href={`#/rechnungen/${e.stornoNummer}`}>{e.stornoNummer}</a></dd></>}
            <dt>Archiv</dt><dd>{!pdf ? 'wird geladen …' : pdf.unveraendert
              ? <span style="color:var(--ok)">✓ unverändert (SHA-256 geprüft)</span>
              : <span style="color:var(--fehler)">✗ Archivdatei wurde verändert!</span>}</dd>
            <dt>E-Rechnung</dt><dd>{{
              ok: <span style="color:var(--ok)">✓ offiziell geprüft (KoSIT-Validator + Mustang)</span>,
              fehler: <span style="color:var(--fehler)">✗ offizielle Prüfung fehlgeschlagen – siehe GitHub Actions im Daten-Repository</span>,
              laeuft: <span class="grau">Prüfung läuft …</span>,
              unbekannt: <span class="grau">noch keine offizielle Prüfung</span>,
            }[pruef]}</dd>
          </dl>
        </div>
        <div class="karte">
          <div style="display:flex;flex-direction:column;gap:10px">
            <button class="knopf" disabled={!pdf} onClick={() => pdf && herunterladen(pdf.bytes, `${e.nummer}.pdf`, 'application/pdf')}>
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
      {pdf && <iframe class="vorschau" src={pdf.url} />}
    </>
  );
}
