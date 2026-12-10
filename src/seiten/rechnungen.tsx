import { kundeFuer } from '../speicher/daten';
import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, summen } from '../kern/betraege';
import { datum, StatusBadge, BezahltKnopf } from '../ui';
import { Icon } from '../icons';

export function RechnungenListe() {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const start = new URLSearchParams(location.hash.split('?')[1] ?? '').get('filter') as any;
  const [filter, setFilter] = useState<'alle' | 'entwurf' | 'offen' | 'bezahlt' | 'storniert'>(start ?? 'alle');
  const [suche, setSuche] = useState('');
  const q = suche.toLowerCase();
  const passt = (t: string) => !q || t.toLowerCase().includes(q);
  const rechnungen = fd.index.rechnungen.filter((e) => {
    if (!passt(`${e.nummer} ${e.kundeName}`)) return false;
    if (filter === 'offen') return e.art === 'rechnung' && e.status === 'ausgestellt' && !e.bezahltAm;
    if (filter === 'bezahlt') return !!e.bezahltAm;
    if (filter === 'storniert') return e.status === 'storniert' || e.art === 'storno';
    return filter === 'alle';
  });
  const entwuerfe = filter === 'alle' || filter === 'entwurf' ? fd.entwuerfe.filter((x) => passt(kundeFuer(x, fd.kunden)?.name ?? '')) : [];

  return (
    <>
      <div class="kopfzeile">
        <div><h1>Rechnungen</h1><p class="unter">{fd.index.rechnungen.length} ausgestellt · {fd.entwuerfe.length} Entwürfe</p></div>
        <div class="rechts"><a class="knopf" href="#/rechnungen/entwurf"><Icon n="plus" groesse={18} /> Neue Rechnung</a></div>
      </div>
      <div class="leiste">
        <div class="segment">
          {(['alle', 'entwurf', 'offen', 'bezahlt', 'storniert'] as const).map((f) => (
            <a class={filter === f ? 'aktiv' : ''} onClick={() => setFilter(f)}>{f === 'alle' ? 'Alle' : f === 'entwurf' ? 'Entwürfe' : f[0].toUpperCase() + f.slice(1)}</a>
          ))}
        </div>
        <div class="suchfeld" style="margin-left:auto"><Icon n="suche" groesse={16} /><input type="search" placeholder="Nummer oder Kunde …" value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} /></div>
      </div>
      <table class="liste handykarten">
        <tr><th>Nummer</th><th>Kunde</th><th>Datum</th><th>Status</th><th class="r">Betrag</th><th /><th /></tr>
        {entwuerfe.map((x) => (
          <tr class="klick" onClick={() => gehe(`/rechnungen/entwurf/${x.id}`)}>
            <td class="grau hk-weg">Entwurf</td><td class="fett hk-titel">{kundeFuer(x, fd.kunden)?.name ?? x.empfaenger?.name ?? '—'}</td><td class="hk-datum">{datum(x.datum)}</td>
            <td class="hk-status"><span class="badge b-entwurf">Entwurf</span></td><td class="r zahlen hk-betrag">{euro(summen(x, fd.firma.kleinunternehmer).bruttoCent)}</td><td class="hk-weg" /><td class="pfeil hk-weg"><Icon n="pfeil" groesse={16} /></td>
          </tr>
        ))}
        {rechnungen.map((e) => (
          <tr class="klick" onClick={() => gehe(`/rechnungen/${e.nummer}`)}>
            <td class="fett hk-titel">{e.nummer}</td><td class="hk-neben">{e.kundeName}</td><td class="hk-datum">{datum(e.datum)}</td><td class="hk-status"><StatusBadge e={e} /></td>
            <td class="r zahlen hk-betrag">{euro(e.bruttoCent)}</td><td class="r hk-aktion"><BezahltKnopf e={e} /></td><td class="pfeil hk-weg"><Icon n="pfeil" groesse={16} /></td>
          </tr>
        ))}
        {!rechnungen.length && !entwuerfe.length && <tr><td colSpan={6} class="leer">{fd.index.rechnungen.length || fd.entwuerfe.length ? 'Keine Rechnungen gefunden.' : <><div class="gross">Noch keine Rechnungen</div><a href="#/rechnungen/entwurf">Erste Rechnung schreiben →</a></>}</td></tr>}
      </table>
    </>
  );
}
