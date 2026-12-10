import { kundeFuer } from '../speicher/daten';
import { useApp } from '../app';
import { euro, summen } from '../kern/betraege';
import { heute } from '../speicher/daten';
import { Icon } from '../icons';
import { datum, StatusBadge } from '../ui';
import { MAHNSTUFEN, naechsteStufe } from '../kern/mahnung';
import { letztesQuartal } from '../kern/paket';
import { pruefeFirma } from '../kern/pruefung';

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
  const umsatz = imJahr.reduce((s, x) => s + x.nettoCent, 0);
  const proMonat = MONATE.map((_, i) => imJahr.filter((x) => Number(x.datum.slice(5, 7)) === i + 1).reduce((s, x) => s + x.nettoCent, 0));
  const max = Math.max(...proMonat, 1);
  const offene = r.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm);
  const offen = offene.reduce((s, x) => s + x.bruttoCent, 0);
  const ueberfaellig = offene.filter((x) => x.faelligAm && x.faelligAm < heute());
  const ueber = ueberfaellig.reduce((s, x) => s + x.bruttoCent, 0);
  const zuMahnen = offene.map((e) => ({ e, stufe: naechsteStufe(e, heute()) })).filter((x) => x.stufe !== undefined);
  const offeneAngebote = fd.angebote.filter((a) => a.status !== 'entwurf' && a.angebotStatus === 'offen');
  const fehlend = pruefeFirma(fd.firma).filter((x) => !x.startsWith('E-Mail-Versand'));
  const aktMonat = new Date().getMonth();

  return (
    <>
      <div class="kopfzeile">
        <div>
          <h1>{begruessung()}</h1>
          <p class="unter">{fd.firma.name} · {new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <div class="rechts"><a class="knopf gross" href="#/rechnungen/entwurf"><Icon n="plus" groesse={18} /> Neue Rechnung</a></div>
      </div>

      {fehlend.length > 0 && (
        <a class="karte firma-fehlt" href={`#/firmen/${fd.firma.id}`}>
          <span class="symbol"><Icon n="einstellungen" groesse={22} /></span>
          <span style="flex:1"><b>Firmendaten vervollständigen</b>
            <span class="grau">Bevor ihr die erste Rechnung ausstellt, braucht die App noch: {fehlend.map(kurzFehlt).join(' · ')}</span></span>
          <span class="knopf klein-knopf">Ergänzen</span>
        </a>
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

      <div class="kacheln">
        <div class="kachel"><div class="lbl">Umsatz {jahr}</div><div class="wert">{euro(umsatz)}</div><div class="neben">netto · {((n) => `${n} Rechnung${n === 1 ? '' : 'en'}`)(imJahr.filter((x) => x.art === 'rechnung').length)}</div></div>
        <div class="kachel klickbar" onClick={() => gehe('/rechnungen?filter=offen')}><div class="lbl">Offen</div><div class="wert">{euro(offen)}</div><div class="neben">{offene.length} Rechnung{offene.length === 1 ? '' : 'en'}</div></div>
        <div class={`kachel klickbar ${ueber ? 'warn' : ''}`} onClick={() => gehe('/rechnungen?filter=offen')}><div class="lbl">Überfällig</div><div class="wert">{euro(ueber)}</div><div class="neben">{ueberfaellig.length ? `${ueberfaellig.length} – bitte nachhaken` : 'alles im grünen Bereich'}</div></div>
        <div class="kachel klickbar" onClick={() => gehe('/angebote')}><div class="lbl">Offene Angebote</div><div class="wert">{offeneAngebote.length}</div><div class="neben">{euro(offeneAngebote.reduce((s, a) => s + summen(a, fd.firma.kleinunternehmer).nettoCent, 0))} netto</div></div>
      </div>

      <div class="zwei-eins">
        <div class="karte">
          <h2>Umsatz pro Monat {jahr}</h2>
          <div class="balken">
            {proMonat.map((w, i) => (
              <div class="spalte" title={`${MONATE[i]}: ${euro(w)}`}>
                <div class={`saeule ${w > 0 ? '' : 'null'}`} style={{ height: `${Math.max(3, Math.round((Math.max(0, w) / max) * 130))}px`, opacity: i > aktMonat ? 0.35 : 1 }} />
                <span class="monat">{MONATE[i]}</span>
              </div>
            ))}
          </div>
        </div>
        <div class="karte">
          <h2>Schnellzugriff</h2>
          <div class="schnell">
            <a href="#/rechnungen/entwurf"><Icon n="rechnung" /> Rechnung schreiben</a>
            <a href="#/angebote/entwurf"><Icon n="liste" /> Angebot schreiben</a>
            <a href="#/kunden/neu"><Icon n="kunden" /> Kunde anlegen</a>
            <a href="#/eingang"><Icon n="eingang" /> Rechnung empfangen</a>
            <a href="#/archiv"><Icon n="archiv" /> Daten sichern</a>
          </div>
        </div>
      </div>

      <h2>Offene Rechnungen</h2>
      {offene.length ? (
        <table class="liste">
          <tr><th>Nummer</th><th>Kunde</th><th>Fällig</th><th>Status</th><th class="r">Betrag</th><th /></tr>
          {offene.map((e) => (
            <tr class="klick" onClick={() => gehe(`/rechnungen/${e.nummer}`)}>
              <td class="fett">{e.nummer}</td><td>{e.kundeName}</td><td>{datum(e.faelligAm)}</td>
              <td><StatusBadge e={e} /></td><td class="r zahlen">{euro(e.bruttoCent)}</td><td class="pfeil"><Icon n="pfeil" groesse={16} /></td>
            </tr>
          ))}
        </table>
      ) : (
        <div class="karte leer"><div class="gross">Keine offenen Rechnungen</div>Alles bezahlt – oder noch nichts geschrieben. <a href="#/rechnungen/entwurf">Erste Rechnung schreiben →</a></div>
      )}

      {fd.entwuerfe.length > 0 && (
        <>
          <h2>Entwürfe</h2>
          <table class="liste">
            <tr><th>Kunde</th><th>Betreff</th><th>Datum</th><th class="r">Betrag</th><th /></tr>
            {fd.entwuerfe.map((x) => (
              <tr class="klick" onClick={() => gehe(`/rechnungen/entwurf/${x.id}`)}>
                <td>{kundeFuer(x, fd.kunden)?.name ?? '—'}</td><td class="grau">{x.betreff}</td><td>{datum(x.datum)}</td>
                <td class="r zahlen">{euro(summen(x, fd.firma.kleinunternehmer).bruttoCent)}</td><td class="pfeil"><Icon n="pfeil" groesse={16} /></td>
              </tr>
            ))}
          </table>
        </>
      )}
    </>
  );
}
