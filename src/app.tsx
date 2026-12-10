import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { GitHubSpeicher, type Speicher, type Verbindung } from './speicher/github';
import { DemoSpeicher } from './speicher/demo';
import { Daten } from './speicher/daten';
import type { Schriften } from './kern/pdf';
import { Anmeldung } from './seiten/anmeldung';
import { Uebersicht } from './seiten/uebersicht';
import { FirmenListe, FirmaFormular } from './seiten/firmen';
import { KundenListe, KundeFormular } from './seiten/kunden';
import { RechnungenListe } from './seiten/rechnungen';
import { RechnungEditor } from './seiten/rechnung_editor';
import { RechnungAnsicht } from './seiten/rechnung_ansicht';
import { Eingang } from './seiten/eingang';
import { Archiv } from './seiten/archiv';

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

  const melde: AppKontext['melde'] = (art, text) => {
    const id = Date.now() + Math.random();
    setMeldungen((m) => [...m, { id, art, text }]);
    if (art !== 'fehler') setTimeout(() => setMeldungen((m) => m.filter((x) => x.id !== id)), 6000);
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
  else if (teil0 === 'kunden') seite = teil1 ? <KundeFormular id={teil1 === 'neu' ? undefined : teil1} /> : <KundenListe />;
  else if (teil0 === 'rechnungen') seite = !teil1 ? <RechnungenListe /> : teil1 === 'entwurf' ? <RechnungEditor id={teil2} /> : <RechnungAnsicht nummer={teil1} />;
  else if (teil0 === 'eingang') seite = <Eingang />;
  else if (teil0 === 'archiv') seite = <Archiv />;
  else seite = <div class="karte leer">Seite nicht gefunden.</div>;

  const aktiv = (p: string) => (('/' + (teil0 ?? '')) === p ? 'aktiv' : '');

  return (
    <Ktx.Provider value={ktx}>
      <header>
        <div class="marke">Rechnungen</div>
        <nav>
          {fd && (
            <>
              <a href="#/" class={aktiv('/')}>Übersicht</a>
              <a href="#/rechnungen" class={aktiv('/rechnungen')}>Rechnungen</a>
              <a href="#/kunden" class={aktiv('/kunden')}>Kunden</a>
              <a href="#/eingang" class={aktiv('/eingang')}>E-Rechnung lesen</a>
              <a href="#/archiv" class={aktiv('/archiv')}>Archiv</a>
            </>
          )}
          <a href="#/firmen" class={aktiv('/firmen')}>Firmen</a>
        </nav>
        {daten.firmen.length > 0 && (
          <div class="firmenwahl">
            Firma
            <select
              value={fd?.firma.id}
              onChange={(e) => ktx.aktion('Lade Firma …', async () => {
                await daten.laden((e.target as HTMLSelectElement).value);
                gehe('/');
              })}
            >
              {daten.firmen.map((f) => <option value={f.id}>{f.name}</option>)}
            </select>
          </div>
        )}
      </header>
      <main>
        {meldungen.map((m) => (
          <div class={`meldung ${m.art}`} key={m.id} onClick={() => setMeldungen((x) => x.filter((y) => y.id !== m.id))}>
            {m.text}
          </div>
        ))}
        {seite}
        <p class="hilfe" style="margin-top:40px">
          Angemeldet als <b>{daten.benutzer}</b> · Daten: {daten.gh.v.owner}/{daten.gh.v.repo} ·{' '}
          <a onClick={() => { localStorage.removeItem(VERBINDUNG); location.reload(); }}>abmelden</a>
          {daten.benutzer === 'demo' && <> · <b style="color:var(--warn)">DEMO-MODUS – Daten nur in diesem Browser</b> · <a onClick={() => { if (confirm('Alle Demo-Daten löschen?')) { DemoSpeicher.zuruecksetzen(); location.reload(); } }}>Demo zurücksetzen</a></>}
        </p>
      </main>
      {lade && <div class="lade"><span>{lade}</span></div>}
    </Ktx.Provider>
  );
}
