import { ServerAnmeldung } from './seiten/anmeldung_server';
import { serverStatus, type ServerIch, type ServerStatus } from './speicher/server';
import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { GitHubSpeicher, SERVER_TOKEN, type Speicher, type Verbindung } from './speicher/github';
import { DemoSpeicher } from './speicher/demo';
import { Daten } from './speicher/daten';
import type { Schriften } from './kern/pdf';
import { Anmeldung } from './seiten/anmeldung';
import { sitzungLaden, sitzungMerken, sitzungVergessen, sitzungVorhanden } from './speicher/sitzung';
import { ZugangSeite } from './seiten/zugang';
import { Uebersicht } from './seiten/uebersicht';
import { FirmenListe, FirmaFormular } from './seiten/firmen';
import { KundenListe, KundeFormular, KundeAkte } from './seiten/kunden';
import { Icon, type IconName } from './icons';
import { RechnungenListe } from './seiten/rechnungen';
import { RechnungEditor } from './seiten/rechnung_editor';
import { AngebotAnsicht, AngeboteListe } from './seiten/angebote';
import { RechnungAnsicht } from './seiten/rechnung_ansicht';
import { Eingang } from './seiten/eingang';
import { Archiv } from './seiten/archiv';
import { Bank } from './seiten/bank';
import { Haushalt } from './seiten/haushalt';
import { ProdukteListe } from './seiten/produkte';
import { Privat } from './seiten/privat';
import { SperrBildschirm } from './seiten/sperre';
import { entsperren, istEntsperrt } from './kern/sperre';
import { BelegSchnell } from './seiten/belegfeld';
import { Betriebsausgaben, Euer } from './seiten/euer';
import { Start } from './seiten/start';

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
  const [meldungen, setMeldungen] = useState<{ id: number; art: string; text: string }[]>([]);
  const [startFehler, setStartFehler] = useState<string>();
  const [menuOffen, setMenuOffen] = useState(false);
  const [plusOffen, setPlusOffen] = useState(false);
  const [, setEntsperrtTick] = useState(0);
  useEffect(() => { setPlusOffen(false); }, [route]);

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
      // Monatlich wiederkehrende Ausgaben (z. B. Leasingrate) im Hintergrund nachbuchen
      if (v !== 'demo' && !d.nurLesen) d.dauerbuchungenNachholen().then((n) => { if (n) { setVersion((x) => x + 1); melde('ok', n === 1 ? '1 monatliche Ausgabe wurde automatisch gebucht.' : `${n} monatliche Ausgaben wurden automatisch gebucht.`); } }).catch(() => { /* beim nächsten Start erneut */ });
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
    const t = setTimeout(() => setMeldungen((m) => m.filter((x) => x.art === 'fehler')), 2500);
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
  const serverAnmelden = async (ich: ServerIch, st?: ServerStatus) => {
    const s2 = st ?? (await serverStatus());
    if (!s2?.daten) return;
    localStorage.setItem('finanzen.benutzer', ich.name);
    localStorage.setItem('finanzen.email', ich.email);
    await verbinden({ token: SERVER_TOKEN, ...s2.daten, rolle: ich.rolle }, ich.name);
  };
  useEffect(() => {
    if (server !== undefined) return;
    serverStatus().then(async (st) => {
      // Umgezogen: die bisherige Adresse leitet automatisch zur neuen weiter
      if (st?.umgezogen && location.origin !== st.umgezogen) { location.replace(st.umgezogen + '/' + location.hash); return; }
      setServer(st);
      if (st?.ich && !JSON.parse(localStorage.getItem(VERBINDUNG) ?? 'null')?.demo) await serverAnmelden(st.ich, st);
    });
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

  if (!daten && (sitzungPruefen || server === undefined)) return <div class="lade"><span>Einen Moment …</span></div>;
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
  const firmenSeite = ['firma', 'privat', 'produkte', 'kunden', 'angebote', 'rechnungen', 'eingang', 'bank', 'archiv', 'ausgaben', 'euer', 'einstellungen', 'briefpapier'].includes(teil0 ?? '');
  let seite;
  if (!teil0) seite = <Start />;
  else if (teil0 === 'haushalt') seite = <Haushalt key={teil1 ?? 'start'} reiter={teil1} />;
  else if (teil0 === 'zugang') seite = <ZugangSeite />;
  else if (teil0 === 'firmen') seite = teil1 === 'neu' ? <FirmaFormular neu /> : teil1 ? <FirmaFormular id={teil1} /> : <FirmenListe />;
  else if (firmenSeite && !fd) seite = <FirmaFormular neu />;
  else if (teil0 === 'firma') seite = <Uebersicht />;
  else if (teil0 === 'einstellungen') seite = <FirmaFormular key="daten" id={fd!.firma.id} />;
  else if (teil0 === 'briefpapier') seite = <FirmaFormular key="brief" id={fd!.firma.id} start="briefpapier" />;
  else if (teil0 === 'kunden') seite = !teil1 ? <KundenListe /> : teil1 === 'neu' ? <KundeFormular /> : teil2 === 'bearbeiten' ? <KundeFormular id={teil1} /> : <KundeAkte id={teil1} />;
  else if (teil0 === 'angebote') seite = !teil1 ? <AngeboteListe /> : teil1 === 'entwurf' ? <RechnungEditor key={teil2 ?? 'neu'} id={teil2} angebot /> : <AngebotAnsicht id={teil1} />;
  else if (teil0 === 'rechnungen') seite = !teil1 ? <RechnungenListe /> : teil1 === 'entwurf' ? <RechnungEditor id={teil2} /> : <RechnungAnsicht nummer={teil1} />;
  else if (teil0 === 'privat') seite = <Privat key={route} teil={teil1} />;
  else if (teil0 === 'produkte') seite = <ProdukteListe key={route} />;
  else if (teil0 === 'eingang') seite = <Eingang />;
  else if (teil0 === 'archiv') seite = <Archiv />;
  else if (teil0 === 'bank') seite = <Bank />;
  else if (teil0 === 'ausgaben') seite = <Betriebsausgaben key={route} />;
  else if (teil0 === 'euer') seite = <Euer />;
  else seite = <div class="karte leer">Seite nicht gefunden.</div>;

  const pfadJetzt = '/' + (teil0 ?? '') + ((teil0 === 'haushalt' || teil0 === 'privat') && teil1 ? '/' + teil1 : '');
  const privatSeite = teil0 === 'privat';
  const gesperrt = !!(firmenSeite && fd?.firma.sperre && !istEntsperrt(fd.firma.id));
  if (firmenSeite && fd?.firma.sperre && !gesperrt) entsperren(fd.firma.id); // Aktivität verlängert die Entsperrung
  if (gesperrt) seite = <SperrBildschirm weiter={() => setEntsperrtTick((t) => t + 1)} />;
  const offen = fd ? fd.index.rechnungen.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm).length : 0;
  const istAktiv = (pfad: string, auch: string[] = []) => [pfad, ...auch].includes(pfadJetzt);
  const link = (pfad: string, icon: IconName, text: string, zahl?: number, auch?: string[]) => (
    <a href={`#${pfad}`} class={istAktiv(pfad, auch) ? 'aktiv' : ''} onClick={() => setMenuOffen(false)}>
      <Icon n={icon} /> {text} {zahl ? <span class="zahl">{zahl}</span> : null}
    </a>
  );
  const tab = (pfad: string, icon: IconName, text: string, auch?: string[]) => (
    <a href={`#${pfad}`} class={`tab ${istAktiv(pfad, auch) && !menuOffen ? 'aktiv' : ''}`} onClick={() => { setMenuOffen(false); setPlusOffen(false); }}>
      <Icon n={icon} groesse={24} /><span>{text}</span>
    </a>
  );
  const firmaOeffnen = (id: string) => ktx.aktion('Öffne Firma …', async () => {
    if (daten.aktiv?.firma.id !== id) await daten.laden(id);
    gehe('/firma');
  });
  const bereichAktiv = !teil0 ? 'start' : teil0 === 'haushalt' ? 'haushalt' : firmenSeite ? fd?.firma.id : teil0;

  return (
    <Ktx.Provider value={ktx}>
      {daten.nurLesen && <style>{'.tableiste .plus,.neu-knopf,.plusblatt,.beleg-leiste,.kopfzeile .rechts .knopf,.bezahlt-knopf,.aktionsleiste{display:none!important}'}</style>}
      <header class="oben">
        <a class="marke" href="#/"><img class="app-symbol" src="./icon-192-cd.png" alt="" /><span>C&amp;D Finanzen</span></a>
        {bereichAktiv !== 'start' && <a class="nachhause" href="#/"><Icon n="start" groesse={17} /> <span>Startseite</span></a>}
        <a class={`zahnrad ${route.startsWith('/zugang') ? 'aktiv' : ''}`} href="#/zugang" title="App-Einstellungen" aria-label="App-Einstellungen"><Icon n="einstellungen" groesse={19} /><span>Einstellungen</span></a>
      </header>
      {daten.nurLesen && <div class="demo-zeile"><Icon n="auge" groesse={15} /> Nur ansehen – du bist als Betrachter angemeldet.</div>}
      {daten.benutzer === 'demo' && <div class="demo-zeile">Demo-Modus – Daten nur in diesem Browser. <a onClick={() => { if (confirm('Demo beenden und Demo-Daten löschen?')) { DemoSpeicher.zuruecksetzen(); localStorage.removeItem(VERBINDUNG); location.reload(); } }}>Demo beenden</a></div>}
      {teil0 === 'haushalt' ? (
        <>
          <div class={`schleier ${menuOffen ? 'an' : ''}`} onClick={() => setMenuOffen(false)} />
          <div class="rahmen">
            <aside class={`leiste-links ${menuOffen ? 'offen' : ''}`}>
              <div class="firmenkopf">
                <div class="logo"><Icon n="haus" groesse={18} /></div>
                <b style="font-size:14.5px;flex:1;min-width:0">Zuhause</b>
              </div>
              <a class="knopf neu-knopf" href="#/haushalt/monat?neu=1" onClick={() => setMenuOffen(false)}><Icon n="plus" groesse={18} /> Ausgabe eintragen</a>
              <nav>
                <div class="navgruppe">{link('/haushalt', 'start', 'Übersicht')}</div>
                <div class="navgruppe"><div class="titel">Gemeinsam</div>
                  {link('/haushalt/einkauf', 'korb', 'Einkaufsliste', daten.haushalt.einkauf.filter((e) => !e.erledigt).length)}
                  {link('/haushalt/monat', 'euro', 'Ausgaben')}
                  {link('/haushalt/fix', 'wiederholen', 'Fixkosten')}
                </div>
              </nav>
            </aside>
            <main>{seite}</main>
          </div>
          <nav class="tableiste">
            {tab('/haushalt', 'start', 'Übersicht')}
            {tab('/haushalt/einkauf', 'korb', 'Einkauf')}
            <button class={`tab plus ${plusOffen ? 'an' : ''}`} onClick={() => setPlusOffen(!plusOffen)} aria-label="Neu"><span><Icon n="plus" groesse={24} /></span></button>
            {tab('/haushalt/monat', 'euro', 'Ausgaben')}
            {tab('/haushalt/fix', 'wiederholen', 'Fixkosten')}
          </nav>
          {plusOffen && (
            <>
              <div class="schleier an" onClick={() => setPlusOffen(false)} />
              <div class="plusblatt" onClick={(e) => { if (!(e.target as HTMLElement).closest('.plus-foto')) setPlusOffen(false); }}>
                <a href="#/haushalt/einkauf?neu=1"><Icon n="korb" /> Auf die Einkaufsliste</a>
                <a href="#/haushalt/monat?neu=1"><Icon n="euro" /> Ausgabe eintragen</a>
                <BelegSchnell ziel="/haushalt/monat?neu=1&foto=1" />
                <a href="#/haushalt/fix?neu=1"><Icon n="wiederholen" /> Fixkosten anlegen</a>
              </div>
            </>
          )}
        </>
      ) : firmenSeite && fd ? (
        <>
          <div class={`schleier ${menuOffen ? 'an' : ''}`} onClick={() => setMenuOffen(false)} />
          <div class={`rahmen ${gesperrt ? 'gesperrt' : ''}`}>
            <aside class={`leiste-links ${menuOffen ? 'offen' : ''}`}>
              <div class="firmenkopf">
                {fd.logo ? <img src={URL.createObjectURL(new Blob([fd.logo.bytes as BlobPart]))} alt="" style="width:34px;height:34px;object-fit:contain;border-radius:9px;background:#fff" />
                  : <div class="logo">{fd.firma.name.trim().charAt(0).toUpperCase()}</div>}
                <b style="font-size:14.5px;flex:1;min-width:0">{fd.firma.name}</b>
              </div>
              <Umschalter privat={privatSeite} />
              {privatSeite ? <>
              <a class="knopf neu-knopf" href="#/privat/ausgaben?neu=1" onClick={() => setMenuOffen(false)}><Icon n="plus" groesse={18} /> Ausgabe eintragen</a>
              <nav>
                <div class="navgruppe">{link('/privat', 'start', 'Übersicht')}</div>
                <div class="navgruppe"><div class="titel">Privat</div>
                  {link('/privat/einnahmen', 'eingang', 'Einnahmen')}
                  {link('/privat/ausgaben', 'euro', 'Ausgaben')}
                  {link('/privat/fix', 'wiederholen', 'Fixkosten')}
                </div>
              </nav>
              </> : <>
              <a class="knopf neu-knopf" href="#/rechnungen/entwurf" onClick={() => setMenuOffen(false)}><Icon n="plus" groesse={18} /> Neue Rechnung</a>
              <nav>
                <div class="navgruppe">{link('/firma', 'start', 'Übersicht')}</div>
                <div class="navgruppe"><div class="titel">Einnahmen</div>
                  {link('/angebote', 'liste', 'Angebote')}
                  {link('/rechnungen', 'rechnung', 'Rechnungen', offen)}
                  {link('/kunden', 'kunden', 'Kunden')}
                  {link('/produkte', 'paket', 'Produkte')}
                </div>
                <div class="navgruppe"><div class="titel">Ausgaben</div>
                  {link('/ausgaben', 'beleg', 'Ausgaben & Belege', fd.eingang.length, ['/eingang'])}
                </div>
                <div class="navgruppe"><div class="titel">Finanzen</div>
                  {link('/euer', 'diagramm', 'Auswertung & Export', 0, ['/archiv'])}
                  {fd.bank.length > 0 && link('/bank', 'bank', 'Geschäftskonto', fd.bank.filter((u) => u.betragCent > 0 && !u.rechnung && !u.ignoriert).length)}
                </div>
                <div class="navgruppe">{link('/einstellungen', 'einstellungen', 'Einstellungen', 0, ['/briefpapier'])}</div>
              </nav>
              </>}
            </aside>
            <main>{!gesperrt && <div class="nur-handy"><Umschalter privat={privatSeite} /></div>}{seite}</main>
          </div>
          {gesperrt ? null : privatSeite ? (
          <nav class="tableiste">
            {tab('/privat', 'start', 'Übersicht')}
            {tab('/privat/einnahmen', 'eingang', 'Einnahmen')}
            <button class={`tab plus ${plusOffen ? 'an' : ''}`} onClick={() => setPlusOffen(!plusOffen)} aria-label="Neu"><span><Icon n="plus" groesse={24} /></span></button>
            {tab('/privat/ausgaben', 'euro', 'Ausgaben')}
            {tab('/privat/fix', 'wiederholen', 'Fixkosten')}
          </nav>
          ) : (
          <nav class="tableiste">
            {tab('/firma', 'start', 'Übersicht')}
            {tab('/rechnungen', 'rechnung', 'Rechnungen', ['/angebote', '/kunden', '/produkte'])}
            <button class={`tab plus ${plusOffen ? 'an' : ''}`} onClick={() => setPlusOffen(!plusOffen)} aria-label="Neu"><span><Icon n="plus" groesse={24} /></span></button>
            {tab('/ausgaben', 'beleg', 'Ausgaben', ['/eingang'])}
            <button class={`tab ${menuOffen ? 'aktiv' : ''}`} onClick={() => { setPlusOffen(false); setMenuOffen(!menuOffen); }}><Icon n="mehr" groesse={24} stil="stroke-width:2" /><span>Mehr</span></button>
          </nav>
          )}
          {plusOffen && (
            <>
              <div class="schleier an" onClick={() => setPlusOffen(false)} />
              <div class="plusblatt" onClick={(e) => { if (!(e.target as HTMLElement).closest('.plus-foto')) setPlusOffen(false); }}>
                {privatSeite ? <>
                <BelegSchnell ziel="/privat/ausgaben?neu=1&foto=1" />
                <a href="#/privat/ausgaben?neu=1"><Icon n="euro" /> Ausgabe eintragen</a>
                <a href="#/privat/einnahmen?neu=1"><Icon n="eingang" /> Einnahme eintragen</a>
                <a href="#/privat/einnahmen?neu=1&entnahme=1"><Icon n="firma" /> Entnahme aus Firma</a>
                <a href="#/privat/fix?neu=1"><Icon n="wiederholen" /> Fixkosten anlegen</a>
                </> : <>
                <a href="#/rechnungen/entwurf"><Icon n="rechnung" /> Neue Rechnung</a>
                <a href="#/angebote/entwurf"><Icon n="liste" /> Neues Angebot</a>
                <a href="#/ausgaben?neu=1"><Icon n="beleg" /> Ausgabe erfassen</a>
                <BelegSchnell ziel="/ausgaben?neu=1&foto=1" />
                </>}
                <a href="#/kunden/neu"><Icon n="kunden" /> Neuer Kunde</a>
              </div>
            </>
          )}
        </>
      ) : (
        <main class="breit">{seite}</main>
      )}
      <div class="meldungen">
        {meldungen.map((m) => (
          <div class={`meldung ${m.art}`} key={m.id} onClick={() => setMeldungen((x) => x.filter((y) => y.id !== m.id))}>{m.text}</div>
        ))}
      </div>
      {lade && <div class="lade"><span>{lade}</span></div>}
    </Ktx.Provider>
  );
}

/** Umschalter oben im Personen-Bereich: Firma | Privat */
function Umschalter({ privat }: { privat: boolean }) {
  return (
    <div class="umschalter">
      <a href="#/firma" class={!privat ? 'aktiv' : ''}><Icon n="firma" groesse={16} /> Firma</a>
      <a href="#/privat" class={privat ? 'aktiv' : ''}><Icon n="haus" groesse={16} /> Privat</a>
    </div>
  );
}
