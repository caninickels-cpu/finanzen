import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { affirmationDesTages } from '../kern/affirmationen';
import { euro } from '../kern/betraege';
import { proMonat } from '../kern/haushalt';
import { Icon } from '../icons';

const PLAETZE = ['Carsten Nickels', 'Daniela Nickels'];

export function Start() {
  const { daten, aktion, gehe } = useApp();
  const [versatz, setVersatz] = useState(0);
  const h = daten.haushalt;
  const einkauf = h.einkauf.filter((e) => !e.erledigt).length;
  const fix = h.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  // Feste Plätze: Haushalt, Carsten, Daniela – sonst nichts
  const rest = [...daten.firmen];
  const nimm = (wort: string) => {
    const i = rest.findIndex((f) => f.name.toLowerCase().includes(wort));
    return i >= 0 ? rest.splice(i, 1)[0] : undefined;
  };
  const plaetze = PLAETZE.map((name) => ({ name, firma: nimm(name.split(' ')[0].toLowerCase()) }));
  for (const p of plaetze) if (!p.firma && rest.length) p.firma = rest.shift();
  for (const f of rest) plaetze.push({ name: f.name, firma: f });
  const oeffnen = (id: string) => aktion('Öffne Firma …', async () => {
    if (daten.aktiv?.firma.id !== id) await daten.laden(id);
    gehe('/firma');
  });

  return (
    <div class="start">
      <p class="ueberschrift-klein">Unsere Finanzen im Überblick</p>
      <h1 key={versatz} class="affirmation" title="Für einen neuen Satz tippen" onClick={() => setVersatz((v) => v + 1)}>{affirmationDesTages(new Date(), versatz)}</h1>
      <div class="startkacheln">
        <a class="startkachel" href="#/haushalt/einkauf">
          <span class="symbol"><Icon n="haus" groesse={30} /></span>
          <b>Haushalt</b>
          <span class="grau">Einkaufsliste, Ausgaben, Fixkosten</span>
          <span class="info">{einkauf ? `${einkauf} Artikel auf der Liste` : 'Einkaufsliste ist leer'} · Fixkosten {euro(fix)}/Monat</span>
        </a>
        {plaetze.map(({ name, firma: f }) => {
          if (!f) return (
            <a class="startkachel neu" href={`#/firmen/neu?name=${encodeURIComponent(name)}`}>
              <span class="symbol"><Icon n="firma" groesse={30} /></span>
              <b>{name}</b>
              <span class="grau">Firma noch nicht eingerichtet</span>
              <span class="info">Jetzt einrichten</span>
            </a>
          );
          const geladen = daten.aktiv?.firma.id === f.id ? daten.aktiv : undefined;
          const offen = geladen?.index.rechnungen.filter((r) => r.art === 'rechnung' && r.status === 'ausgestellt' && !r.bezahltAm) ?? [];
          const ueber = offen.filter((r) => r.faelligAm && r.faelligAm < new Date().toISOString().slice(0, 10)).length;
          return (
            <a class="startkachel" onClick={() => oeffnen(f.id)}>
              <span class="symbol"><Icon n="firma" groesse={30} /></span>
              <b>{f.name}</b>
              <span class="grau">Rechnungen, Kunden, Ausgaben, EÜR</span>
              <span class="info">{geladen ? (ueber ? `${ueber} überfällig – bitte mahnen` : offen.length ? `${offen.length} offene Rechnung${offen.length === 1 ? '' : 'en'} · ${euro(offen.reduce((s, r) => s + r.bruttoCent, 0))}` : 'keine offenen Rechnungen') : 'Firma öffnen'}</span>
            </a>
          );
        })}
      </div>
      <p class="hilfe" style="text-align:center;margin-top:30px"><a href="#/zugang">Benutzer & Passwort</a></p>
    </div>
  );
}
