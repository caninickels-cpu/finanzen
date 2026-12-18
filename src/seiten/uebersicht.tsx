import { useState } from 'preact/hooks';
import { kundeFuer } from '../speicher/daten';
import { useApp } from '../app';
import { euro, summen } from '../kern/betraege';
import { heute } from '../speicher/daten';
import { Icon } from '../icons';
import { BezahltKnopf, datum, StatusBadge } from '../ui';
import { MAHNSTUFEN, naechsteStufe } from '../kern/mahnung';
import { letztesQuartal } from '../kern/paket';
import { pruefeFirma } from '../kern/pruefung';
import { monatsCheck } from '../kern/euer';

const kurzFehlt = (m: string) =>
  m.startsWith('Anschrift') ? 'Anschrift' : m.startsWith('Steuernummer') ? 'Steuernummer oder USt-IdNr.' : m.startsWith('Telefon') ? 'Telefon'
    : m.startsWith('E-Mail') ? 'E-Mail' : m.startsWith('IBAN fehlt') ? 'IBAN' : m.replace(/ \(.*\)/, '').replace(/\.$/, '');

const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

function begruessung(): string {
  const h = new Date().getHours();
  return h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
}

export function Uebersicht() {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const jahr = heute().slice(0, 4);
  const r = fd.index.rechnungen;
  const imJahr = r.filter((x) => x.datum.startsWith(jahr));
  const proMonat = MONATE.map((_, i) => imJahr.filter((x) => Number(x.datum.slice(5, 7)) === i + 1).reduce((s, x) => s + x.nettoCent, 0));
  const max = Math.max(...proMonat, 1);
  // Quartale: netto, Umsatzsteuer (abzuführen), brutto – nach Rechnungsdatum (Soll-Versteuerung)
  const aktQ = Math.floor(new Date().getMonth() / 3);
  const quartale = [0, 1, 2, 3].map((q) => {
    const l = imJahr.filter((x) => Math.floor((Number(x.datum.slice(5, 7)) - 1) / 3) === q);
    const netto = l.reduce((s2, x) => s2 + x.nettoCent, 0);
    const brutto = l.reduce((s2, x) => s2 + x.bruttoCent, 0);
    return { q, netto, ust: brutto - netto, brutto, anzahl: l.length };
  });
  const [qWahl, setQWahl] = useState(aktQ);
  const qa = quartale[qWahl];
  const offene = r.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm);
  const offen = offene.reduce((s, x) => s + x.bruttoCent, 0);
  const ueberfaellig = offene.filter((x) => x.faelligAm && x.faelligAm < heute());
  const ueber = ueberfaellig.reduce((s, x) => s + x.bruttoCent, 0);
  const zuMahnen = offene.map((e) => ({ e, stufe: naechsteStufe(e, heute()) })).filter((x) => x.stufe !== undefined);
  const offeneAngebote = fd.angebote.filter((a) => a.status !== 'entwurf' && a.angebotStatus === 'offen');
  const fehlend = pruefeFirma(fd.firma).filter((x) => !x.startsWith('E-Mail-Versand'));
  const aktMonat = new Date().getMonth();
  const check = monatsCheck(fd.betrieb, fd.bank, heute());

  return (
    <>
      <div class="kopfzeile">
        <div>
          <h1>{begruessung()}</h1>
          <p class="unter">{fd.firma.name} · {new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
      </div>

      {fehlend.length > 0 && (
        <a class="karte firma-fehlt" href={`#/firmen/${fd.firma.id}`}>
          <span class="symbol"><Icon n="einstellungen" groesse={22} /></span>
          <span style="flex:1"><b>Firmendaten vervollständigen</b>
            <span class="grau">Bevor ihr die erste Rechnung ausstellt, braucht die App noch: {fehlend.map(kurzFehlt).join(' · ')}</span></span>
          <span class="knopf klein-knopf">Ergänzen</span>
        </a>
      )}

      {(check.ohneBeleg > 0 || check.zahlungenOffen > 0) && (
        <div class="meldung info mit-icon monats-check" style="justify-content:space-between;flex-wrap:wrap;gap:10px">
          <span><Icon n="haken" groesse={17} /> <b>Monats-Check:</b>{' '}
            {[check.ohneBeleg ? `${check.ohneBeleg} ${check.ohneBeleg === 1 ? 'Ausgabe' : 'Ausgaben'} ohne Beleg` : '', check.zahlungenOffen ? `${check.zahlungenOffen} ${check.zahlungenOffen === 1 ? 'Zahlungseingang' : 'Zahlungseingänge'} nicht zugeordnet` : ''].filter(Boolean).join(' · ')}
            <span class="grau"> – bis zum 10. des Folgemonats erledigen</span></span>
          <span style="display:flex;gap:8px">
            {check.ohneBeleg > 0 && <a class="knopf zweit klein-knopf" href="#/ausgaben">Ausgaben</a>}
            {check.zahlungenOffen > 0 && <a class="knopf zweit klein-knopf" href="#/bank">Konto</a>}
          </span>
        </div>
      )}

      {daten.drive && !fd.sicherungen.some((x) => x.zeitraum === letztesQuartal(heute()).ordner) && (
        <div class="meldung info mit-icon" style="justify-content:space-between;flex-wrap:wrap;gap:10px">
          <span><Icon n="archiv" groesse={17} /> {letztesQuartal(heute()).titel} ist abgeschlossen – noch nicht in Google Drive gesichert.</span>
          <a class="knopf zweit klein-knopf" href="#/archiv">Jetzt sichern</a>
        </div>
      )}

      {zuMahnen.length > 0 && (
        <div class="karte erinnerung">
          <div class="erinnerung-kopf"><Icon n="uhr" groesse={20} /><div><b>{zuMahnen.length === 1 ? '1 Rechnung ist überfällig' : `${zuMahnen.length} Rechnungen sind überfällig`}</b><span class="grau"> · zusammen {euro(zuMahnen.reduce((s, x) => s + x.e.bruttoCent, 0))}</span></div></div>
          {zuMahnen.map(({ e, stufe }) => {
            const letzte = e.mahnungen?.[e.mahnungen.length - 1];
            return (
              <div class="erinnerung-zeile">
                <div><b>{e.nummer}</b> · {e.kundeName} · {euro(e.bruttoCent)}
                  <div class="grau klein">{letzte ? `${MAHNSTUFEN[letzte.stufe]} vom ${datum(letzte.datum)} – Frist am ${datum(letzte.frist)} abgelaufen` : `fällig seit ${datum(e.faelligAm)}`}</div></div>
                <div class="leiste" style="margin:0">
                  <button class="knopf zweit klein-knopf" onClick={() => gehe(`/rechnungen/${e.nummer}`)}>Bezahlt?</button>
                  <button class="knopf klein-knopf" onClick={() => gehe(`/rechnungen/${e.nummer}?mahnen=1`)}>{MAHNSTUFEN[stufe!]} erstellen</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div class="kacheln drei">
        <div class="kachel klickbar" onClick={() => gehe('/rechnungen?filter=offen')}><div class="lbl">Offen</div><div class="wert">{euro(offen)}</div><div class="neben">{offene.length} Rechnung{offene.length === 1 ? '' : 'en'}</div></div>
        <div class={`kachel klickbar ${ueber ? 'warn' : ''}`} onClick={() => gehe('/rechnungen?filter=offen')}><div class="lbl">Überfällig</div><div class="wert">{euro(ueber)}</div><div class="neben">{ueberfaellig.length ? `${ueberfaellig.length} – bitte nachhaken` : 'alles im grünen Bereich'}</div></div>
        <div class="kachel klickbar" onClick={() => gehe('/angebote')}><div class="lbl">Offene Angebote</div><div class="wert">{offeneAngebote.length}</div><div class="neben">{euro(offeneAngebote.reduce((s, a) => s + summen(a, fd.firma.kleinunternehmer).nettoCent, 0))} netto</div></div>
      </div>

      <div class="karte umsatz-karte">
        <div class="umsatz-kopf">
          <h2 style="margin:0">Umsatz {jahr}</h2>
          <div class="segment">
            {quartale.map((x) => <a class={qWahl === x.q ? 'aktiv' : ''} onClick={() => setQWahl(x.q)}>Q{x.q + 1}</a>)}
          </div>
        </div>
        <div class="umsatz-zahlen">
          <div><span class="lbl">Netto</span><b>{euro(qa.netto)}</b></div>
          <div class="ust"><span class="lbl">Umsatzsteuer</span><b>{euro(qa.ust)}</b><span class="neben">abzuführen</span></div>
          <div><span class="lbl">Brutto</span><b>{euro(qa.brutto)}</b></div>
        </div>
        <p class="hilfe" style="margin:0 0 18px">Q{qWahl + 1}/{jahr}{qWahl === aktQ ? ' (laufendes Quartal)' : ''} · {qa.anzahl} Rechnung{qa.anzahl === 1 ? '' : 'en'} nach Rechnungsdatum, Stornos sind abgezogen. Vorsteuer aus Ausgaben ist hier nicht abgezogen.</p>
        {proMonat.some((w) => w !== 0) ? (
          <div class="balken">
            {proMonat.map((w, i) => (
              <div class={`spalte ${Math.floor(i / 3) === qWahl ? '' : 'blass'}`} title={`${MONATE[i]}: ${euro(w)} netto`} onClick={() => setQWahl(Math.floor(i / 3))}>
                <div class={`saeule ${w > 0 ? '' : 'null'}`} style={{ height: `${Math.max(3, Math.round((Math.max(0, w) / max) * 130))}px`, opacity: i > new Date().getMonth() ? 0.35 : 1 }} />
                <span class="monat">{MONATE[i]}</span>
              </div>
            ))}
          </div>
        ) : <p class="grau" style="margin:0">Sobald die erste Rechnung ausgestellt ist, seht ihr hier euren Umsatz Monat für Monat.</p>}
      </div>

      <h2>Offene Rechnungen</h2>
      {offene.length ? (
        <table class="liste handykarten">
          <tr><th>Nummer</th><th>Kunde</th><th>Fällig</th><th>Status</th><th class="r">Betrag</th><th /><th /></tr>
          {offene.map((e) => (
            <tr class="klick" onClick={() => gehe(`/rechnungen/${e.nummer}`)}>
              <td class="fett hk-titel">{e.nummer}</td><td class="hk-neben">{e.kundeName}</td><td class="hk-datum">{datum(e.faelligAm)}</td>
              <td class="hk-status"><StatusBadge e={e} /></td><td class="r zahlen hk-betrag">{euro(e.bruttoCent)}</td><td class="r hk-aktion"><BezahltKnopf e={e} /></td><td class="pfeil hk-weg"><Icon n="pfeil" groesse={16} /></td>
            </tr>
          ))}
        </table>
      ) : (
        <div class="karte leer"><div class="gross">Keine offenen Rechnungen</div>Alles bezahlt – oder noch nichts geschrieben. <a href="#/rechnungen/entwurf">Erste Rechnung schreiben →</a></div>
      )}

      {fd.entwuerfe.length > 0 && (
        <>
          <h2>Entwürfe</h2>
          <table class="liste handykarten">
            <tr><th>Kunde</th><th>Betreff</th><th>Datum</th><th class="r">Betrag</th><th /></tr>
            {fd.entwuerfe.map((x) => (
              <tr class="klick" onClick={() => gehe(`/rechnungen/entwurf/${x.id}`)}>
                <td class="fett hk-titel">{kundeFuer(x, fd.kunden)?.name ?? x.empfaenger?.name ?? '—'}</td><td class="grau hk-neben">{x.betreff}</td><td class="hk-datum">{datum(x.datum)}</td>
                <td class="r zahlen hk-betrag">{euro(summen(x, fd.firma.kleinunternehmer).bruttoCent)}</td><td class="pfeil hk-weg"><Icon n="pfeil" groesse={16} /></td>
              </tr>
            ))}
          </table>
        </>
      )}
    </>
  );
}
