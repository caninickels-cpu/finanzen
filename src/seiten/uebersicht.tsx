import { useApp } from '../app';
import { euro, summen } from '../kern/betraege';
import { heute } from '../speicher/daten';
import { datum, StatusBadge } from '../ui';

export function Uebersicht() {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const jahr = heute().slice(0, 4);
  const r = fd.index.rechnungen;
  const umsatz = r.filter((x) => x.datum.startsWith(jahr)).reduce((s, x) => s + x.nettoCent, 0);
  const offene = r.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm);
  const offen = offene.reduce((s, x) => s + x.bruttoCent, 0);
  const ueber = offene.filter((x) => x.faelligAm && x.faelligAm < heute()).reduce((s, x) => s + x.bruttoCent, 0);
  const fehlend = !fd.firma.iban || !fd.firma.telefon || !fd.firma.email;

  return (
    <>
      <div class="leiste">
        <h1 style="margin:0">{fd.firma.name}</h1>
        <div class="rechts"><a class="knopf gross" href="#/rechnungen/entwurf">+ Neue Rechnung</a></div>
      </div>
      {fehlend && (
        <div class="meldung warn">
          Für E-Rechnungen fehlen noch Firmendaten (Telefon, E-Mail oder IBAN). <a href={`#/firmen/${fd.firma.id}`}>Jetzt ergänzen</a>
        </div>
      )}
      <div class="kacheln">
        <div class="kachel"><div class="lbl">Umsatz {jahr} (netto)</div><div class="wert">{euro(umsatz)}</div></div>
        <div class="kachel"><div class="lbl">Offene Forderungen</div><div class="wert">{euro(offen)}</div></div>
        <div class={`kachel ${ueber ? 'warn' : ''}`}><div class="lbl">Davon überfällig</div><div class="wert">{euro(ueber)}</div></div>
        <div class="kachel"><div class="lbl">Entwürfe</div><div class="wert">{fd.entwuerfe.length}</div></div>
      </div>

      <h2>Offene Rechnungen</h2>
      {offene.length ? (
        <table class="liste">
          <tr><th>Nummer</th><th>Kunde</th><th>Datum</th><th>Fällig</th><th>Status</th><th class="r">Betrag</th></tr>
          {offene.map((e) => (
            <tr class="klick" onClick={() => gehe(`/rechnungen/${e.nummer}`)}>
              <td class="fett">{e.nummer}</td><td>{e.kundeName}</td><td>{datum(e.datum)}</td><td>{datum(e.faelligAm)}</td>
              <td><StatusBadge e={e} /></td><td class="r">{euro(e.bruttoCent)}</td>
            </tr>
          ))}
        </table>
      ) : <div class="karte leer">Keine offenen Rechnungen.</div>}

      {fd.entwuerfe.length > 0 && (
        <>
          <h2>Entwürfe</h2>
          <table class="liste">
            <tr><th>Kunde</th><th>Betreff</th><th>Datum</th><th class="r">Betrag</th></tr>
            {fd.entwuerfe.map((x) => (
              <tr class="klick" onClick={() => gehe(`/rechnungen/entwurf/${x.id}`)}>
                <td>{fd.kunden.find((k) => k.id === x.kundeId)?.name ?? '—'}</td><td>{x.betreff}</td><td>{datum(x.datum)}</td>
                <td class="r">{euro(summen(x.positionen, fd.firma.kleinunternehmer).bruttoCent)}</td>
              </tr>
            ))}
          </table>
        </>
      )}
    </>
  );
}
