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

  async function verbinden(v: Verbindung | 'demo') {
    setLade('Verbinde …');
    setStartFehler(undefined);
    try {
      const gh: Speicher = v === 'demo' ? new DemoSpeicher() : new GitHubSpeicher(v);
      const info = await gh.pruefen();
      if (!info.schreiben) throw new Error('Der Token hat keine Schreibrechte auf das Daten-Repository.');
      const d = new Daten(gh, schriften, info.login);
      await d.laden();
      localStorage.setItem(VERBINDUNG, JSON.stringify(v === 'demo' ? { demo: true } : v));
      setDaten(d);
      setVersion((x) => x + 1);
      if (!info.privat) melde('warn', 'Achtung: Das Daten-Repository ist ÖFFENTLICH. Bitte in GitHub auf „Private“ stellen!');
    } catch (e) {
      setStartFehler((e as Error).message);
    } finally {
      setLade(undefined);
    }
  }

  // Beim Seitenwechsel erledigte Erfolgsmeldungen ausblenden (Fehler bleiben, bis sie angeklickt werden)
  useEffect(() => {
    const t = setTimeout(() => setMeldungen((m) => m.filter((x) => x.art === 'fehler')), 2500);
    return () => clearTimeout(t);
  }, [route]);

  useEffect(() => {
    const roh = localStorage.getItem(VERBINDUNG);
    if (roh) {
      const v = JSON.parse(roh);
      verbinden(v.demo ? 'demo' : v);
    }
  }, []);

  const gehe = (p: string) => (location.hash = p);

  if (!daten) {
    return (
      <>
        {lade && <div class="lade"><span>{lade}</span></div>}
        <Anmeldung fehler={startFehler} onVerbinden={verbinden} onDemo={() => verbinden('demo')} />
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
      setLade(text);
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
  let seite;
  if (!fd && teil0 !== 'firmen') seite = <FirmaFormular neu />;
  else if (!teil0) seite = <Uebersicht />;
  else if (teil0 === 'firmen') seite = teil1 === 'neu' ? <FirmaFormular neu /> : teil1 ? <FirmaFormular id={teil1} /> : <FirmenListe />;
  else if (teil0 === 'kunden') seite = !teil1 ? <KundenListe /> : teil1 === 'neu' ? <KundeFormular /> : teil2 === 'bearbeiten' ? <KundeFormular id={teil1} /> : <KundeAkte id={teil1} />;
  else if (teil0 === 'rechnungen') seite = !teil1 ? <RechnungenListe /> : teil1 === 'entwurf' ? <RechnungEditor id={teil2} /> : <RechnungAnsicht nummer={teil1} />;
  else if (teil0 === 'eingang') seite = <Eingang />;
  else if (teil0 === 'archiv') seite = <Archiv />;
  else if (teil0 === 'bank') seite = <Bank />;
  else seite = <div class="karte leer">Seite nicht gefunden.</div>;

  const bereich = '/' + (teil0 ?? '');
  const offen = fd ? fd.index.rechnungen.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm).length : 0;
  const link = (pfad: string, icon: IconName, text: string, zahl?: number) => (
    <a href={`#${pfad}`} class={`${bereich === pfad ? 'aktiv' : ''} ${!fd && pfad !== '/firmen' ? 'aus' : ''}`} onClick={() => setMenuOffen(false)}>
      <Icon n={icon} /> {text} {zahl ? <span class="zahl">{zahl}</span> : null}
    </a>
  );

  return (
    <Ktx.Provider value={ktx}>
      <div class="mobilkopf">
        <button onClick={() => setMenuOffen(true)} aria-label="Menü">☰</button>
        <span>{fd?.firma.name ?? 'Rechnungen'}</span>
      </div>
      <div class={`schleier ${menuOffen ? 'an' : ''}`} onClick={() => setMenuOffen(false)} />
      <div class="rahmen">
        <aside class={`leiste-links ${menuOffen ? 'offen' : ''}`}>
          <div class="firmenkopf">
            <div class="logo">{(fd?.firma.name ?? 'R').trim().charAt(0).toUpperCase()}</div>
            <div>
              {daten.firmen.length > 0 ? (
                <select
                  value={fd?.firma.id}
                  title="Firma wechseln"
                  onChange={(e) => ktx.aktion('Lade Firma …', async () => {
                    await daten.laden((e.target as HTMLSelectElement).value);
                    gehe('/');
                  })}
                >
                  {daten.firmen.map((f) => <option value={f.id}>{f.name}</option>)}
                </select>
              ) : <b style="font-size:14px">Rechnungen</b>}
              <div class="klein">{fd ? (fd.firma.kleinunternehmer ? 'Kleinunternehmer' : 'regelbesteuert') : 'noch keine Firma'}</div>
            </div>
          </div>
          {fd && <a class="knopf neu-knopf" href="#/rechnungen/entwurf" onClick={() => setMenuOffen(false)}><Icon n="plus" groesse={18} /> Neue Rechnung</a>}
          <nav>
            <div class="navgruppe">{link('/', 'start', 'Übersicht')}</div>
            <div class="navgruppe"><div class="titel">Verkauf</div>
              {link('/rechnungen', 'rechnung', 'Rechnungen', offen)}
              {link('/kunden', 'kunden', 'Kunden', fd?.kunden.length)}
            </div>
            <div class="navgruppe"><div class="titel">Einkauf</div>
              {link('/eingang', 'eingang', 'Eingangsrechnungen', fd?.eingang.length)}
            </div>
            <div class="navgruppe"><div class="titel">Finanzen</div>
              {link('/bank', 'bank', 'Bank', fd ? fd.bank.filter((u) => u.betragCent > 0 && !u.rechnung && !u.ignoriert).length : 0)}
            </div>
            <div class="navgruppe"><div class="titel">Verwaltung</div>
              {link('/archiv', 'archiv', 'Archiv & Export')}
              {link('/firmen', 'firma', 'Firmen')}
            </div>
          </nav>
          <div class="fuss-links">
            {daten.benutzer === 'demo' && <div class="demo-band"><b>Demo-Modus</b> – Daten nur in diesem Browser.<br /><a onClick={() => { if (confirm('Alle Demo-Daten löschen?')) { DemoSpeicher.zuruecksetzen(); location.reload(); } }}>Demo zurücksetzen</a></div>}
            Angemeldet als <b>{daten.benutzer}</b><br />
            <a onClick={() => { if (confirm('Auf diesem Gerät abmelden? Deine Daten bleiben in GitHub erhalten.')) { localStorage.removeItem(VERBINDUNG); location.reload(); } }}>Abmelden</a>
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
