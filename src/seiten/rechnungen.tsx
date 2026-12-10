import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, summen } from '../kern/betraege';
import { datum, StatusBadge } from '../ui';

export function RechnungenListe() {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const [filter, setFilter] = useState<'alle' | 'entwurf' | 'offen' | 'bezahlt' | 'storniert'>('alle');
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
  const entwuerfe = filter === 'alle' || filter === 'entwurf' ? fd.entwuerfe.filter((x) => passt(fd.kunden.find((k) => k.id === x.kundeId)?.name ?? '')) : [];

  return (
    <>
      <div class="leiste"><h1 style="margin:0">Rechnungen</h1>
        <div class="rechts"><a class="knopf" href="#/rechnungen/entwurf">+ Neue Rechnung</a></div></div>
      <div class="leiste filter">
        {(['alle', 'entwurf', 'offen', 'bezahlt', 'storniert'] as const).map((f) => (
          <a class={filter === f ? 'aktiv' : ''} onClick={() => setFilter(f)}>{f === 'alle' ? 'Alle' : f === 'entwurf' ? 'Entwürfe' : f[0].toUpperCase() + f.slice(1)}</a>
        ))}
        <input type="text" placeholder="Suchen …" value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} style="max-width:240px;margin-left:auto" />
      </div>
      <table class="liste">
        <tr><th>Nummer</th><th>Kunde</th><th>Datum</th><th>Status</th><th class="r">Betrag</th></tr>
        {entwuerfe.map((x) => (
          <tr class="klick" onClick={() => gehe(`/rechnungen/entwurf/${x.id}`)}>
            <td class="grau">Entwurf</td><td>{fd.kunden.find((k) => k.id === x.kundeId)?.name ?? '—'}</td><td>{datum(x.datum)}</td>
            <td><span class="badge b-entwurf">Entwurf</span></td><td class="r">{euro(summen(x.positionen, fd.firma.kleinunternehmer).bruttoCent)}</td>
          </tr>
        ))}
        {rechnungen.map((e) => (
          <tr class="klick" onClick={() => gehe(`/rechnungen/${e.nummer}`)}>
            <td class="fett">{e.nummer}</td><td>{e.kundeName}</td><td>{datum(e.datum)}</td><td><StatusBadge e={e} /></td>
            <td class="r">{euro(e.bruttoCent)}</td>
          </tr>
        ))}
        {!rechnungen.length && !entwuerfe.length && <tr><td colSpan={5} class="leer">Keine Rechnungen gefunden.</td></tr>}
      </table>
    </>
  );
}
