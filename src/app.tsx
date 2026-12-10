import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { GitHubSpeicher, type Speicher, type Verbindung } from './speicher/github';
import { DemoSpeicher } from './speicher/demo';
import { Daten } from './speicher/daten';
import type { Schriften } from './kern/pdf';
import { Anmeldung } from './seiten/anmeldung';
import { Uebersicht } from './seiten/uebersicht';
import { FirmenListe, FirmaFormular } from './seiten/firmen';
import { KundenListe, KundeFormular, KundeAkte } from './seiten/kunden';
import { Icon, type IconName } from './icons';
import { RechnungenListe } from './seiten/rechnungen';
import { RechnungEditor } from './seiten/rechnung_editor';
import { RechnungAnsicht } from './seiten/rechnung_ansicht';
import { Eingang } from './seiten/eingang';
import { Archiv } from './seiten/archiv';
import { Bank } from './seiten/bank';
import { HaushaltUebersicht, HaushaltAusgaben, HaushaltBudget, Einkaufsliste } from './seiten/haushalt';

const VERBINDUNG = 'rechnungen.verbindung';

let schriftenCache: Promise<Schriften> | undefined;
function schriften(): Promise<Schriften> {
  schriftenCache ??= Promise.all(
    ['Inter-Regular.ttf', 'Inter-SemiBold.ttf'].map(async (f) => new Uint8Array(await (await fetch(`${import.meta.env.BASE_URL}fonts/${f}`)).arrayBuffer())),
  ).then(([normal, fett]) => ({ normal, fett }));
  return schriftenCache;
}

export interface AppKontext {
  daten: Daten;
  version: number;
  neu: () => void;
  gehe: (pfad: string) => void;
  /** Führt eine Aktion mit Ladeanzeige und Fehlermeldung aus. */
  aktion: <T>(text: string, fn: () => Promise<T>) => Promise<T | undefined>;
  melde: (art: 'ok' | 'fehler' | 'info' | 'warn', text: string) => void;
}

const Ktx = createContext<AppKontext>(null as any);
export const useApp = () => useContext(Ktx);

function useHash(): string {
  const [h, setH] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const f = () => setH(location.hash.slice(1) || '/');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
}

export function App() {
  const route = useHash();
  const [daten, setDaten] = useState<Daten>();
  const [version, setVersion] = useState(0);
  const [lade, setLade] = useState<string>();
  const [meldungen, setMeldungen] = useState<{ id: number; art: string; text: string }[]>([]);
  const [startFehler, setStartFehler] = useState<string>();
  const [menuOffen, setMenuOffen] = useState(false);

  const melde: AppKontext['melde'] = (art, text) => {
    const id = Date.now() + Math.random();
    setMeldungen((m) => [...m, { id, art, text }]);
    setTimeout(() => setMeldungen((m) => m.filter((x) => x.id !== id)), art === 'fehler' ? 15000 : 4000);
  };

  async function verbinden(v: Verbindung | 'demo', person = ''): Promise<boolean> {
    setLade('Verbinde …');
    setStartFehler(undefined);
    try {
      const gh: Speicher = v === 'demo' ? new DemoSpeicher() : new GitHubSpeicher(v);
      const info = await gh.pruefen();
      if (!info.schreiben) throw new Error('Der Token hat keine Schreibrechte auf das Daten-Repository.');
      const d = new Daten(gh, schriften, info.login);
      d.person = v === 'demo' ? 'Demo' : person;
      await d.laden();
      if (v === 'demo') localStorage.setItem(VERBINDUNG, JSON.stringify({ demo: true }));
      else localStorage.removeItem(VERBINDUNG); // Klartext-Token der alten Version entfernen
      setDaten(d);
      setVersion((x) => x + 1);
      if (!info.privat) melde('warn', 'Achtung: Das Daten-Repository ist ÖFFENTLICH. Bitte in GitHub auf „Private“ stellen!');
      return true;
    } catch (e) {
      setStartFehler((e as Error).message);
      return false;
    } finally {
      setLade(undefined);
    }
  }

  // Beim Seitenwechsel erledigte Erfolgsmeldungen ausblenden (Fehler bleiben, bis sie angeklickt werden)
  useEffect(() => {
    const t = setTimeout(() => setMeldungen((m) => m.filter((x) => x.art === 'fehler')), 2500);
    return () => clearTimeout(t);
  }, [route]);

  // Demo startet direkt; ein Klartext-Token aus der alten Version wird beim Passwort-Festlegen übernommen
  const [altToken] = useState<string | undefined>(() => {
    try { const v = JSON.parse(localStorage.getItem(VERBINDUNG) ?? 'null'); return v && !v.demo ? v.token : undefined; } catch { return undefined; }
  });
  useEffect(() => {
    try { if (JSON.parse(localStorage.getItem(VERBINDUNG) ?? 'null')?.demo) verbinden('demo'); } catch { /* egal */ }
  }, []);

  const gehe = (p: string) => (location.hash = p);

  if (!daten) {
    return (
      <>
        {lade && <div class="lade"><span>{lade}</span></div>}
        <Anmeldung fehler={startFehler} altToken={altToken} onVerbinden={(v, p) => verbinden(v, p)} onDemo={() => { verbinden('demo'); }} />
      </>
    );
  }

  const ktx: AppKontext = {
    daten,
    version,
    neu: () => setVersion((x) => x + 1),
    gehe,
    melde,
    aktion: async (text, fn) => {
      if (text) setLade(text);
      try {
        const r = await fn();
        setVersion((x) => x + 1);
        return r;
      } catch (e) {
        console.error(e);
        melde('fehler', (e as Error).message);
        return undefined;
      } finally {
        setLade(undefined);
      }
    },
  };

  const fd = daten.aktiv;
  const [teil0, teil1, teil2] = route.split('?')[0].split('/').filter(Boolean);
  const firmenSeite = ['firma', 'kunden', 'rechnungen', 'eingang', 'bank', 'archiv'].includes(teil0 ?? '');
  let seite;
  if (!teil0) seite = <HaushaltUebersicht />;
  else if (teil0 === 'haushalt') seite = teil1 === 'ausgaben' ? <HaushaltAusgaben /> : teil1 === 'budget' ? <HaushaltBudget /> : teil1 === 'einkauf' ? <Einkaufsliste /> : <HaushaltUebersicht />;
  else if (teil0 === 'firmen') seite = teil1 === 'neu' ? <FirmaFormular neu /> : teil1 ? <FirmaFormular id={teil1} /> : <FirmenListe />;
  else if (firmenSeite && !fd) seite = <FirmaFormular neu />;
  else if (teil0 === 'firma') seite = <Uebersicht />;
  else if (teil0 === 'kunden') seite = !teil1 ? <KundenListe /> : teil1 === 'neu' ? <KundeFormular /> : teil2 === 'bearbeiten' ? <KundeFormular id={teil1} /> : <KundeAkte id={teil1} />;
  else if (teil0 === 'rechnungen') seite = !teil1 ? <RechnungenListe /> : teil1 === 'entwurf' ? <RechnungEditor id={teil2} /> : <RechnungAnsicht nummer={teil1} />;
  else if (teil0 === 'eingang') seite = <Eingang />;
  else if (teil0 === 'archiv') seite = <Archiv />;
  else if (teil0 === 'bank') seite = <Bank />;
  else seite = <div class="karte leer">Seite nicht gefunden.</div>;

  const pfadJetzt = '/' + [teil0, teil0 === 'haushalt' ? teil1 : undefined].filter(Boolean).join('/');
  const offen = fd ? fd.index.rechnungen.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm).length : 0;
  const link = (pfad: string, icon: IconName | string, text: string, zahl?: number, aus = false) => (
    <a href={`#${pfad}`} class={`${pfadJetzt === pfad ? 'aktiv' : ''} ${aus ? 'aus' : ''}`} onClick={() => setMenuOffen(false)}>
      {icon.length > 2 ? <Icon n={icon as IconName} /> : <span style="width:20px;text-align:center">{icon}</span>} {text} {zahl ? <span class="zahl">{zahl}</span> : null}
    </a>
  );
  const h = daten.haushalt;
  const einkaufOffen = h.einkauf.filter((e) => !e.erledigt).length;
  const ohneKat = h.buchungen.filter((b) => !b.kategorie).length;

  return (
    <Ktx.Provider value={ktx}>
      <div class="mobilkopf">
        <button onClick={() => setMenuOffen(true)} aria-label="Menü">☰</button>
        <span>{firmenSeite && fd ? fd.firma.name : 'Haushalt'}</span>
      </div>
      <div class={`schleier ${menuOffen ? 'an' : ''}`} onClick={() => setMenuOffen(false)} />
      <div class="rahmen">
        <aside class={`leiste-links ${menuOffen ? 'offen' : ''}`}>
          <div class="firmenkopf">
            <div class="logo">N</div>
            <div><b style="font-size:15px">Familie Nickels</b><div class="klein">{daten.person ? `Hallo ${daten.person}` : 'Haushalt & Firmen'}</div></div>
          </div>
          <nav>
            <div class="navgruppe"><div class="titel">Haushalt</div>
              {link('/', 'start', 'Übersicht')}
              {link('/haushalt/ausgaben', 'bank', 'Ausgaben & Konto', ohneKat)}
              {link('/haushalt/budget', '🎯', 'Budget')}
              {link('/haushalt/einkauf', '🧺', 'Einkaufsliste', einkaufOffen)}
            </div>
            <div class="navgruppe"><div class="titel">Firma</div>
              {daten.firmen.length > 0 ? (
                <div class="firmenkopf" style="padding:2px 10px 8px">
                  <select value={fd?.firma.id} title="Firma wechseln" style="background-color:var(--blau-zart);border-radius:10px;padding:7px 26px 7px 10px;background-position:right 10px center"
                    onChange={(e) => ktx.aktion('Lade Firma …', async () => {
                      await daten.laden((e.target as HTMLSelectElement).value);
                      gehe('/firma');
                    })}>
                    {daten.firmen.map((f) => <option value={f.id}>{f.name}</option>)}
                  </select>
                </div>
              ) : <a href="#/firmen/neu" onClick={() => setMenuOffen(false)}><Icon n="plus" /> Firma anlegen</a>}
              {fd && <>
                {link('/firma', 'firma', 'Übersicht')}
                {link('/rechnungen', 'rechnung', 'Rechnungen', offen)}
                {link('/kunden', 'kunden', 'Kunden', fd.kunden.length)}
                {link('/eingang', 'eingang', 'Eingangsrechnungen', fd.eingang.length)}
                {link('/bank', 'bank', 'Geschäftskonto', fd.bank.filter((u) => u.betragCent > 0 && !u.rechnung && !u.ignoriert).length)}
                {link('/archiv', 'archiv', 'Archiv & Export')}
              </>}
            </div>
            <div class="navgruppe"><div class="titel">Einstellungen</div>
              {link('/firmen', 'firma', 'Firmen verwalten')}
            </div>
          </nav>
          <div class="fuss-links">
            {daten.benutzer === 'demo' && <div class="demo-band"><b>Demo-Modus</b> – Daten nur in diesem Browser.<br /><a onClick={() => { if (confirm('Alle Demo-Daten löschen?')) { DemoSpeicher.zuruecksetzen(); localStorage.removeItem(VERBINDUNG); location.reload(); } }}>Demo beenden</a></div>}
            <a onClick={() => location.reload()}>🔒 Abmelden</a>
          </div>
        </aside>
        <main>{seite}</main>
      </div>
      <div class="meldungen">
        {meldungen.map((m) => (
          <div class={`meldung ${m.art}`} key={m.id} onClick={() => setMeldungen((x) => x.filter((y) => y.id !== m.id))}>{m.text}</div>
        ))}
      </div>
      {lade && <div class="lade"><span>{lade}</span></div>}
    </Ktx.Provider>
  );
}
