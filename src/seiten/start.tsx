import { useApp } from '../app';
import { euro } from '../kern/betraege';
import { proMonat } from '../kern/haushalt';
import { Icon } from '../icons';

export function Start() {
  const { daten, aktion, gehe } = useApp();
  const h = daten.haushalt;
  const einkauf = h.einkauf.filter((e) => !e.erledigt).length;
  const fix = h.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const stunde = new Date().getHours();
  const oeffnen = (id: string) => aktion('Öffne Firma …', async () => {
    if (daten.aktiv?.firma.id !== id) await daten.laden(id);
    gehe('/firma');
  });

  return (
    <div class="start">
      <h1>{stunde < 11 ? 'Guten Morgen' : stunde < 18 ? 'Hallo' : 'Guten Abend'}</h1>
      <p class="unter">Wohin möchtest du?</p>
      <div class="startkacheln">
        <a class="startkachel" href="#/haushalt/einkauf">
          <span class="symbol"><Icon n="haus" groesse={30} /></span>
          <b>Haushalt</b>
          <span class="grau">Einkaufsliste, Ausgaben, Fixkosten</span>
          <span class="info">{einkauf ? `${einkauf} Artikel auf der Liste` : 'Einkaufsliste ist leer'} · Fixkosten {euro(fix)}/Monat</span>
        </a>
        {daten.firmen.map((f) => {
          const geladen = daten.aktiv?.firma.id === f.id ? daten.aktiv : undefined;
          const offen = geladen?.index.rechnungen.filter((r) => r.art === 'rechnung' && r.status === 'ausgestellt' && !r.bezahltAm) ?? [];
          return (
            <a class="startkachel" onClick={() => oeffnen(f.id)}>
              <span class="symbol"><Icon n="firma" groesse={30} /></span>
              <b>{f.name}</b>
              <span class="grau">Rechnungen, Ausgaben, EÜR</span>
              <span class="info">{geladen ? (offen.length ? `${offen.length} offene Rechnung${offen.length === 1 ? '' : 'en'} · ${euro(offen.reduce((s, r) => s + r.bruttoCent, 0))}` : 'keine offenen Rechnungen') : 'Firma öffnen'}</span>
            </a>
          );
        })}
        {daten.firmen.length < 2 && (
          <a class="startkachel neu" href="#/firmen/neu">
            <span class="symbol"><Icon n="plus" groesse={30} /></span>
            <b>Firma anlegen</b>
            <span class="grau">{daten.firmen.length ? 'z. B. die zweite Firma' : 'z. B. Carsten Nickels und Daniela Nickels'}</span>
          </a>
        )}
      </div>
      {daten.firmen.length >= 2 && <p class="hilfe" style="text-align:center;margin-top:28px"><a href="#/firmen">Firmen verwalten</a></p>}
    </div>
  );
}
