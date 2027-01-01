import { ServerAnmeldung } from './seiten/anmeldung_server';
import { serverStatus, type ServerIch, type ServerStatus } from './speicher/server';
import { NichtAngemeldet, schnappschussLesen, schnappschussLoeschen, startHolen } from './speicher/start';
import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { GitHubSpeicher, SERVER_TOKEN, type Speicher, type Verbindung } from './speicher/github';
import { DemoSpeicher } from './speicher/demo';
import { Daten } from './speicher/daten';
import { Anmeldung } from './seiten/anmeldung';
import { sitzungLaden, sitzungMerken, sitzungVorhanden } from './speicher/sitzung';
import { ZugangSeite } from './seiten/zugang';
import { Icon, type IconName } from './icons';
import { Haushalt } from './seiten/haushalt';
import { Privat } from './seiten/privat';
import { BeitragZeile } from './seiten/privat';
import { Bald, Gemeinsam, GemeinsamKonto, Notizen, SchnellBlatt } from './seiten/zuhause';

const VERBINDUNG = 'rechnungen.verbindung';


export interface AppKontext {
  daten: Daten;
  version: number;
  neu: () => void;
  gehe: (pfad: string) => void;
  /** Führt eine Aktion mit Ladeanzeige und Fehlermeldung aus. */
  aktion: <T>(text: string, fn: () => Promise<T>) => Promise<T | undefined>;
  melde: (art: 'ok' | 'fehler' | 'info' | 'warn', text: string) => void;
  /** Kurze Meldung mit „Rückgängig“ (z. B. nach dem Löschen) */
  rueckgaengig: (text: string, fn: () => void) => void;
  /** Frischen Stand vom Server holen (Nach-unten-Ziehen) */
  auffrischen: () => Promise<void>;
}

/** Kurzes Vibrieren als Rückmeldung (Android; iPhone ignoriert es) */
export const tippen = (ms = 12) => { try { navigator.vibrate?.(ms); } catch { /* egal */ } };

const Ktx = createContext<AppKontext>(null as any);
export const useApp = () => useContext(Ktx);

function useHash(): string {
  const [h, setH] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    let pfad = location.hash.split('?')[0];
    const f = () => {
      setH(location.hash.slice(1) || '/');
      // Neue Seite immer von oben zeigen (nicht an der alten Scroll-Position)
      const neu = location.hash.split('?')[0];
      if (neu !== pfad) { pfad = neu; window.scrollTo(0, 0); }
    };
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
  const [meldungen, setMeldungen] = useState<{ id: number; art: string; text: string; zurueck?: () => void }[]>([]);
  const [startFehler, setStartFehler] = useState<string>();
  const [plusOffen, setPlusOffen] = useState(false);
  // Seitenwechsel wie in einer App: tiefer = von rechts, zurück = von links
  const tiefe = (r: string) => r.split('?')[0].split('/').filter(Boolean).length;
  const vorher = useRef(tiefe(route));
  const [richtung, setRichtung] = useState('');
  useEffect(() => { const t = tiefe(route); setRichtung(t > vorher.current ? 'vor' : t < vorher.current ? 'zurueck' : ''); vorher.current = t; }, [route]);
  // Großer Titel → schmale Leiste beim Scrollen
  const [kompakt, setKompakt] = useState('');
  useEffect(() => {
    const f = () => { const h = document.querySelector('main.app-inhalt h1'); const unten = h ? window.scrollY > 12 && h.getBoundingClientRect().bottom < 50 : false; setKompakt(unten ? (h!.textContent ?? '') : ''); };
    addEventListener('scroll', f, { passive: true }); f();
    return () => removeEventListener('scroll', f);
  }, [route]);
  // Vom linken Rand wischen = zurück (nur in Unterseiten)
  useEffect(() => {
    let s: { x: number; y: number } | null = null;
    const an = (e: TouchEvent) => { const t = e.touches[0]; s = t.clientX < 24 && tiefe(location.hash.slice(1)) >= 2 ? { x: t.clientX, y: t.clientY } : null; };
    const aus = (e: TouchEvent) => { if (!s) return; const t = e.changedTouches[0]; if (t.clientX - s.x > 80 && Math.abs(t.clientY - s.y) < 60) history.back(); s = null; };
    addEventListener('touchstart', an, { passive: true }); addEventListener('touchend', aus, { passive: true });
    return () => { removeEventListener('touchstart', an); removeEventListener('touchend', aus); };
  }, []);
  // Schnell-Eintragen schließt beim Seitenwechsel; „?plus“ (App-Verknüpfung „Ausgabe“) öffnet es direkt
  useEffect(() => { setPlusOffen(new URLSearchParams(route.split('?')[1] ?? '').has('plus')); }, [route]);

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
      const d = new Daten(gh, info.login);
      d.person = v === 'demo' ? 'Demo' : person;
      await d.laden();
      // Eigenes privates Finanzbuch (nur das des angemeldeten Benutzers)
      try { await d.privatHolen(v === 'demo'); } catch (e) { console.error(e); melde('warn', `Dein privates Finanzbuch konnte gerade nicht geladen werden: ${(e as Error).message}`); }
      // E-Mail des angemeldeten Benutzers = Absender beim Versand
      if (v !== 'demo' && !localStorage.getItem('finanzen.email')) {
        try {
          const l = await d.einstellungLesen<{ name: string; email?: string }[]>('einstellungen/benutzer.json');
          const ich = l?.find((x) => x.name.trim().toLowerCase() === person.trim().toLowerCase());
          if (ich?.email) localStorage.setItem('finanzen.email', ich.email);
        } catch { /* egal */ }
      }
      // Nach dem Registrieren: in die Benutzerliste eintragen
      try {
        const reg = JSON.parse(localStorage.getItem('finanzen.registriert') ?? 'null');
        if (reg && v !== 'demo' && !d.nurLesen) {
          await d.einstellungAendern<{ name: string; email?: string; rolle: string }[]>('einstellungen/benutzer.json', `Benutzer: ${reg.name}`, (alt) =>
            [...(alt ?? []).filter((x) => x.name.trim().toLowerCase() !== reg.name.toLowerCase()), { name: reg.name, email: reg.email, rolle: 'admin' }]);
          localStorage.removeItem('finanzen.registriert');
        }
      } catch { /* nicht schlimm */ }
      if (v === 'demo') localStorage.setItem(VERBINDUNG, JSON.stringify({ demo: true }));
      else {
        localStorage.removeItem(VERBINDUNG); // Klartext-Token der alten Version entfernen
        await sitzungMerken(v, person);
      }
      setDaten(d);
      setVersion((x) => x + 1);
      if (!info.privat) melde('warn', 'Achtung: Das Daten-Repository ist ÖFFENTLICH. Bitte in GitHub auf „Private“ stellen!');
      if (info.ablauf) {
        const tage = Math.round((new Date(info.ablauf.replace(' UTC', 'Z').replace(' ', 'T')).getTime() - Date.now()) / 864e5);
        if (tage <= 30) melde('warn', `Euer GitHub-Schlüssel läuft in ${Math.max(tage, 0)} Tagen ab. Bitte unter Zahnrad → „Dein Login für alle Geräte“ einen neuen ohne Ablaufdatum hinterlegen.`);
      }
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
    const t = setTimeout(() => setMeldungen((m) => m.filter((x) => x.art === 'fehler' || x.zurueck)), 2500);
    return () => clearTimeout(t);
  }, [route]);

  // Demo startet direkt; ein Klartext-Token aus der alten Version wird beim Passwort-Festlegen übernommen
  const [altToken] = useState<string | undefined>(() => {
    try { const v = JSON.parse(localStorage.getItem(VERBINDUNG) ?? 'null'); return v && !v.demo ? v.token : undefined; } catch { return undefined; }
  });
  const resetLink = location.hash.startsWith('#/passwort-neu');
  const [sitzungPruefen, setSitzungPruefen] = useState(() => !resetLink && sitzungVorhanden());
  // Server-Betrieb (eigene Web-Adresse): Anmeldung mit E-Mail/Benutzername + Passwort, kein GitHub-Schlüssel im Browser
  const [server, setServer] = useState<ServerStatus | null | undefined>(() => (location.hostname.endsWith('github.io') ? null : undefined));
  /** Server-Betrieb: alles in einer Anfrage laden; mit Schnappschuss sofort anzeigen und im Hintergrund auffrischen */
  const serverStarten = async (): Promise<boolean> => {
    const bauen = (ich: ServerIch, repo: { owner: string; repo: string; branch: string }) => {
      const d = new Daten(new GitHubSpeicher({ token: SERVER_TOKEN, ...repo, rolle: ich.rolle }), ich.name);
      d.person = ich.name; d.ich = ich;
      localStorage.setItem('finanzen.benutzer', ich.name);
      localStorage.setItem('finanzen.email', ich.email);
      return d;
    };
    const schnell = schnappschussLesen();
    let d: Daten | undefined;
    if (schnell) {
      d = bauen(schnell.ich, schnell.daten);
      d.ausSchnappschuss(schnell);
      setDaten(d); setVersion((x) => x + 1);
    } else setLade('Lade …');
    try {
      const j = await startHolen();
      if (!d || d.person !== j.ich.name) { d = bauen(j.ich, j.daten); }
      await d.ausStart(j);
      d.merken(j.ich);
      setDaten(d); setVersion((x) => x + 1);
      return true;
    } catch (e) {
      if (e instanceof NichtAngemeldet) { schnappschussLoeschen(); setDaten(undefined); return false; }
      if (d) { melde('warn', `Gerade keine Verbindung – du siehst den letzten Stand. (${(e as Error).message})`); return true; }
      setKeinServer(true);
      return true; // nicht „abgemeldet“ – nur keine Antwort
    } finally { setLade(undefined); }
  };
  const serverAnmelden = async (_ich: ServerIch) => { await serverStarten(); };
  const [keinServer, setKeinServer] = useState(false);
  const serverPruefen = async () => {
    setKeinServer(false);
    // Nur wenn der Server sicher „nicht angemeldet“ meldet, kommt die Anmeldung – nie bei langsamer Antwort
    if (await serverStarten()) { setServer((alt) => alt ?? ({ server: true, eingerichtet: true, ich: null, daten: null } as unknown as ServerStatus)); return; }
    if (schnappschussLesen()) return;
    const st = await Promise.race([serverStatus(), new Promise<null>((r) => setTimeout(() => r(null), 15000))]);
    if (st) { setServer(st); return; }
    setKeinServer(true);
  };
  useEffect(() => {
    if (server !== undefined) return;
    if (JSON.parse(localStorage.getItem(VERBINDUNG) ?? 'null')?.demo || location.hostname.endsWith('github.io')) { setServer(null); return; }
    serverPruefen();
  }, []);
  useEffect(() => {
    if (server === undefined) return;
    try { if (JSON.parse(localStorage.getItem(VERBINDUNG) ?? 'null')?.demo) { verbinden('demo'); return; } } catch { /* egal */ }
    if (server) { setSitzungPruefen(false); return; }
    // Angemeldet bleiben: gespeicherte Sitzung wiederherstellen (nicht beim Link aus der Passwort-E-Mail)
    if (!resetLink && sitzungVorhanden()) {
      sitzungLaden().then(async (s) => {
        if (s) await verbinden(s.v, s.person);
        setSitzungPruefen(false);
      });
    }
  }, [server]);

  const gehe = (p: string) => (location.hash = p);

  if (!daten && keinServer) return (
    <div class="lade"><span style="flex-direction:column;gap:12px;text-align:center;max-width:300px">
      Der Server antwortet gerade nicht. Du bist weiter angemeldet.
      <button class="knopf" onClick={() => { setLade('Einen Moment …'); serverPruefen().finally(() => setLade(undefined)); }}>Erneut versuchen</button>
    </span></div>
  );
  if (!daten && (sitzungPruefen || server === undefined)) return <div class="lade"><span>{lade ?? 'Einen Moment …'}</span></div>;
  if (!daten && server) {
    return (
      <>
        {lade && <div class="lade"><span>{lade}</span></div>}
        <ServerAnmeldung eingerichtet={server.eingerichtet} fehler={startFehler} onFertig={(ich) => serverAnmelden(ich)} onDemo={() => { verbinden('demo'); }} />
      </>
    );
  }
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
    rueckgaengig: (text, fn) => {
      const id = Date.now() + Math.random();
      setMeldungen((m) => [...m.filter((x) => !x.zurueck), { id, art: 'rueck', text, zurueck: fn }]);
      setTimeout(() => setMeldungen((m) => m.filter((x) => x.id !== id)), 5000);
    },
    auffrischen: async () => {
      if (daten.benutzer === 'demo') return;
      try { const j = await startHolen(); await daten.ausStart(j); daten.merken(j.ich); setVersion((x) => x + 1); }
      catch (e) { melde('warn', `Gerade keine Verbindung. (${(e as Error).message})`); }
    },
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

  // Alte Adressen (Lesezeichen, App-Verknüpfungen) auf die neuen umlenken
  const ALT: Record<string, string> = { '/haushalt': '/gemeinsam', '/haushalt/einkauf': '/', '/einkauf': '/', '/haushalt/monat': '/gemeinsam/ausgaben', '/haushalt/fix': '/gemeinsam/fix', '/person': '/privat' };
  const [pfadRoh, abfrage] = route.split('?');
  if (ALT[pfadRoh]) { location.replace(`#${ALT[pfadRoh]}${abfrage ? '?' + abfrage : ''}`); return null; }
  const [teil0, teil1] = pfadRoh.split('/').filter(Boolean);
  let seite;
  if (!teil0) seite = <Haushalt key="einkauf" reiter="einkauf" />;
  else if (teil0 === 'notizen') { seite = <Notizen />; }
  else if (teil0 === 'gemeinsam') {
    if (!teil1) seite = <Gemeinsam />;
    else if (teil1 === 'ausgaben') seite = <Haushalt key="monat" reiter="monat" />;
    else if (teil1 === 'fix') seite = <Haushalt key="fix" reiter="fix" />;
    else if (teil1 === 'konto') seite = <GemeinsamKonto Beitrag={BeitragZeile} />;
    else if (teil1 === 'vertraege') seite = <Bald titel="Versicherungen & Briefe" icon="beleg" text="Verträge und wichtige Briefe an einem Ort – mit Erinnerung, bevor eine Kündigungsfrist abläuft." />;
    else if (teil1 === 'auto') seite = <Bald titel="Auto & Tanken" icon="auto" text="Tankbelege, TÜV- und Service-Termine und was das Auto im Monat kostet." />;
    else if (teil1 === 'haus') seite = <Bald titel="Haus" icon="haus" text="Handwerker, Wartungen und Zählerstände – damit nichts vergessen wird." />;
    else seite = <div class="karte leer">Seite nicht gefunden.</div>;
  }
  else if (teil0 === 'privat') { seite = <Privat key={route} teil={teil1} />; }
  else if (teil0 === 'zugang') { seite = <ZugangSeite />; }
  else seite = <div class="karte leer">Seite nicht gefunden.</div>;

  const bereich = !teil0 ? 'start' : teil0;
  const tab = (pfad: string, icon: IconName, text: string, aktiv: boolean) => (
    <a href={`#${pfad}`} class={`tab ${aktiv ? 'aktiv' : ''}`} aria-current={aktiv ? 'page' : undefined}>
      <Icon n={icon} groesse={23} /><span>{text}</span>
    </a>
  );

  return (
    <Ktx.Provider value={ktx}>
      {daten.nurLesen && <style>{'.tableiste .plus,.schnellblatt,.beleg-leiste,.kopfzeile .rechts .knopf,.aktionsleiste{display:none!important}'}</style>}
      <a class={`rund-knopf zahnrad-fix ${bereich === 'zugang' ? 'an' : ''}`} href={bereich === 'zugang' ? '#/' : '#/zugang'} title={bereich === 'zugang' ? 'Schließen' : 'Einstellungen'} aria-label={bereich === 'zugang' ? 'Einstellungen schließen' : 'Einstellungen'}>
        <Icon n={bereich === 'zugang' ? 'kreuz' : 'einstellungen'} groesse={19} />
      </a>
      {daten.nurLesen && <div class="demo-zeile"><Icon n="auge" groesse={15} /> Nur ansehen – du bist als Betrachter angemeldet.</div>}
      {daten.benutzer === 'demo' && <div class="demo-zeile">Demo-Modus – Daten nur in diesem Browser. <a onClick={() => { if (confirm('Demo beenden und Demo-Daten löschen?')) { DemoSpeicher.zuruecksetzen(); localStorage.removeItem('finanzen.demo.privat'); localStorage.removeItem(VERBINDUNG); location.reload(); } }}>Demo beenden</a></div>}
      <div class={`kompakt-leiste ${kompakt ? 'an' : ''}`} aria-hidden="true">{kompakt}</div>
      <main class={`app-inhalt ${richtung}`} key={route.split('?')[0]}>{seite}</main>
      <nav class="tableiste" aria-label="Hauptmenü">
        {tab('/', 'korb', 'Einkaufen', bereich === 'start')}
        {tab('/notizen', 'liste', 'Notizen', bereich === 'notizen')}
        <button class={`tab plus ${plusOffen ? 'an' : ''}`} onClick={() => setPlusOffen(!plusOffen)} aria-label="Schnell eintragen" aria-expanded={plusOffen}><span><Icon n="plus" groesse={24} /></span></button>
        {tab('/gemeinsam', 'gemeinsam', 'Gemeinsam', bereich === 'gemeinsam')}
        {tab('/privat', 'person', 'Privat', bereich === 'privat')}
      </nav>
      {plusOffen && <SchnellBlatt schliessen={() => setPlusOffen(false)} />}
      <div class="meldungen">
        {meldungen.map((m) => (
          m.zurueck
            ? <div class="meldung rueck" key={m.id}><span>{m.text}</span><button type="button" onClick={() => { setMeldungen((x) => x.filter((y) => y.id !== m.id)); tippen(); m.zurueck!(); }}>Rückgängig</button></div>
            : <div class={`meldung ${m.art}`} key={m.id} onClick={() => setMeldungen((x) => x.filter((y) => y.id !== m.id))}>{m.text}</div>
        ))}
      </div>
      {lade && <div class="lade"><span>{lade}</span></div>}
    </Ktx.Provider>
  );
}
