import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { affirmationDesTages } from '../kern/affirmationen';
import { euro } from '../kern/betraege';
import { proMonat } from '../kern/haushalt';
import { Icon } from '../icons';
import { istEntsperrt } from '../kern/sperre';
import type { FirmenIndex } from '../speicher/daten';
import { hatCode } from '../speicher/zugang';
import { codeMerker } from './zugang';
import { firmaVorlage } from './firmen';
import { neueId } from '../speicher/daten';

const PLAETZE = ['Daniela Nickels', 'Carsten Nickels'];

export function Start() {
  const { daten, aktion, gehe } = useApp();
  const [indizes, setIndizes] = useState<Record<string, FirmenIndex | undefined>>({});
  // Hinweis, solange der angemeldete Benutzer keinen Wiederherstellungscode hat (einmal geprüft, dann gemerkt)
  const [codeFehlt, setCodeFehlt] = useState(false);
  useEffect(() => {
    const ich = localStorage.getItem('finanzen.benutzer') ?? '';
    if (!ich || daten.benutzer === 'demo' || localStorage.getItem(codeMerker(ich)) === 'ja') return;
    hatCode(ich).then((x) => { if (x) localStorage.setItem(codeMerker(ich), 'ja'); else setCodeFehlt(true); }).catch(() => undefined);
  }, []);
  useEffect(() => {
    Promise.all(daten.firmen.map(async (f) => [f.id, await daten.indexVon(f.id).catch(() => undefined)] as const))
      .then((l) => setIndizes(Object.fromEntries(l)));
  }, [daten.firmen.length]);
  const [versatz, setVersatz] = useState(0);
  const h = daten.haushalt;
  const einkauf = h.einkauf.filter((e) => !e.erledigt).length;
  const fix = h.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const monat = new Date().toISOString().slice(0, 7);
  const einzahlung = h.beitraege.reduce((s, b) => s + b.betragCent, 0);
  const restMonat = einzahlung ? einzahlung - fix - h.ausgaben.filter((a) => a.datum.startsWith(monat)).reduce((s, a) => s + a.betragCent, 0) : undefined;
  // Feste Plätze: Haushalt, Daniela, Carsten – sonst nichts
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

  // Firma beim ersten Öffnen still anlegen – Anschrift, Steuer und Bank kommen später in den Firmendaten
  const anlegen = (name: string) => aktion('Öffne Firma …', async () => {
    const f = firmaVorlage(name, neueId());
    await daten.firmaSpeichern(f);
    gehe('/firma');
  });

  return (
    <div class="start">
      <p class="ueberschrift-klein">Unsere Finanzen im Überblick</p>
      <h1 key={versatz} class="affirmation" title="Für einen neuen Satz tippen" onClick={() => setVersatz((v) => v + 1)}>{affirmationDesTages(new Date(), versatz)}</h1>
      <div class="startkacheln">
        <a class="startkachel" href="#/haushalt">
          <span class="symbol"><Icon n="haus" groesse={30} /></span>
          <b>Zuhause</b>
          <span class="grau">Einkaufsliste, Ausgaben, Fixkosten</span>
          <span class="info">{restMonat !== undefined ? <>Übrig im Monat: <span style="white-space:nowrap">{euro(restMonat)}</span></> : <>Fixkosten <span style="white-space:nowrap">{euro(fix)}/Monat</span></>}{einkauf ? ` · ${einkauf} auf der Liste` : ''}</span>
        </a>
        {plaetze.map(({ name, firma: f }) => {
          if (!f) return (
            <a class="startkachel" onClick={() => anlegen(name)}>
              <span class="symbol"><Icon n="firma" groesse={30} /></span>
              <b>{name}</b>
              <span class="grau">Firma & Privat</span>
              <span class="info">Öffnen</span>
            </a>
          );
          const geladen = indizes[f.id] ? { index: indizes[f.id]! } : undefined;
          const offen = geladen?.index.rechnungen.filter((r) => r.art === 'rechnung' && r.status === 'ausgestellt' && !r.bezahltAm) ?? [];
          const ueber = offen.filter((r) => r.faelligAm && r.faelligAm < new Date().toISOString().slice(0, 10)).length;
          return (
            <a class="startkachel" onClick={() => oeffnen(f.id)}>
              <span class="symbol"><Icon n="firma" groesse={30} /></span>
              <b>{f.name}{f.sperre && <span class="kachel-schloss" title="Mit PIN geschützt"><Icon n="schloss" groesse={16} /></span>}</b>
              <span class="grau">Firma & Privat</span>
              <span class="info">{f.sperre && !istEntsperrt(f.id) ? 'Mit PIN geschützt' : geladen ? (ueber ? `${ueber} überfällig – bitte mahnen` : offen.length ? `${offen.length} offene Rechnung${offen.length === 1 ? '' : 'en'} · ${euro(offen.reduce((s, r) => s + r.bruttoCent, 0))}` : 'keine offenen Rechnungen') : 'Firma öffnen'}</span>
            </a>
          );
        })}
      </div>
      {codeFehlt && <a class="hinweis-karte" href="#/zugang?code=1"><Icon n="hinweis" groesse={18} /><span><b>Wiederherstellungscode erstellen</b> – damit du ein vergessenes Passwort selbst zurücksetzen kannst.</span></a>}
      <a class="app-einstellungen" href="#/zugang"><Icon n="einstellungen" groesse={18} /><span>App-Einstellungen</span><Icon n="pfeil" groesse={15} /></a>
    </div>
  );
}
