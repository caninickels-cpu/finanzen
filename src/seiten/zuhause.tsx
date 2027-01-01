/**
 * Zuhause: Startseite (Spruch + vier Felder), Gemeinsam, Notizen & To-dos und das Schnell-Eintragen.
 * Beträge sind auf der Startseite verborgen, bis man das Auge antippt (Privatsphäre unterwegs).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { tippen, useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { EINNAHME_KATEGORIEN } from '../kern/privat';
import { GELD_KATEGORIEN, monatsName, proMonat, type AusgabeArt } from '../kern/haushalt';
import { heute, neueId, plusTage, type Notiz } from '../speicher/daten';
import { Icon, type IconName } from '../icons';
import { BelegSchnell } from './belegfeld';
import { AbhakListe, Zeile, ZiehenZumAktualisieren, datumKurz } from '../ui';

// ------------------------------------------------------------ Spruch ----
const SPRUECHE: [string, string][] = [
  ['Heute ist ein guter Tag', 'für einen guten Tag.'],
  ['Gemeinsam ist alles', 'ein bisschen leichter.'],
  ['Kleine Schritte, jeden Tag –', 'so wächst etwas Großes.'],
  ['Jeder Tag ist eine neue Seite.', 'Schreiben wir eine schöne.'],
  ['Dankbarkeit macht aus dem,', 'was wir haben, genug.'],
  ['Wir haben schon so viel geschafft.', 'Der Rest klappt auch.'],
  ['Zuhause ist da,', 'wo wir zusammen lachen.'],
  ['Ruhe ist auch', 'ein Fortschritt.'],
  ['Heute zählt,', 'was uns guttut.'],
  ['Alles, was wir brauchen,', 'beginnt mit einem Lächeln.'],
  ['Mut heißt:', 'einfach anfangen.'],
  ['Wir sind ein Team.', 'Jeden Tag aufs Neue.'],
  ['Gute Dinge brauchen Zeit.', 'Wir haben sie.'],
  ['Freu dich', 'auf das Kleine.'],
  ['Leicht ist das neue', 'Perfekt.'],
  ['Was heute gelingt,', 'darf gefeiert werden.'],
  ['Ein ruhiger Kopf', 'trifft gute Entscheidungen.'],
  ['Wir wachsen', 'an jedem Tag.'],
  ['Zusammen', 'sind wir zuhause.'],
  ['Heute ist Platz', 'für etwas Schönes.'],
  ['Vertrauen ist', 'unser stärkstes Fundament.'],
  ['Weniger müssen,', 'mehr dürfen.'],
  ['Jeder Schritt zählt –', 'auch der kleine.'],
  ['Wir machen es uns', 'schön.'],
  ['Gelassenheit steht uns', 'richtig gut.'],
];
/** Wechselt fünfmal am Tag von selbst (alle knapp fünf Stunden) */
export function spruchJetzt(d = new Date()): [string, string] {
  const tag = Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / 864e5);
  return SPRUECHE[(tag * 5 + Math.floor(d.getHours() / 4.8)) % SPRUECHE.length];
}

const AUGE = 'finanzen.betraege-zeigen';

// Beträge auf Gemeinsam/Privat verbergen, bis das Auge angetippt wird (gilt bis die App geschlossen wird)
let augeAuf = (() => { try { return sessionStorage.getItem(AUGE) !== '0'; } catch { return true; } })();
const augeHoerer = new Set<(z: boolean) => void>();
/** Betrag zeigen – oder „•••• €“, wenn über das Auge verborgen */
export function G({ children }: { children: preact.ComponentChildren }) {
  const [auf, setAuf] = useState(augeAuf);
  useEffect(() => { augeHoerer.add(setAuf); return () => { augeHoerer.delete(setAuf); }; }, []);
  return <>{auf ? children : '•••• €'}</>;
}
export function AugeKnopf() {
  const [auf, setAuf] = useState(augeAuf);
  useEffect(() => { augeHoerer.add(setAuf); return () => { augeHoerer.delete(setAuf); }; }, []);
  const um = () => {
    augeAuf = !augeAuf;
    try { sessionStorage.setItem(AUGE, augeAuf ? '1' : '0'); } catch { /* egal */ }
    augeHoerer.forEach((f) => f(augeAuf));
  };
  return (
    <button type="button" class={`rund-knopf auge-knopf ${auf ? 'an' : ''}`} onClick={um} aria-pressed={auf} aria-label={auf ? 'Beträge verbergen' : 'Beträge zeigen'} title={auf ? 'Beträge verbergen' : 'Beträge zeigen'}>
      <Icon n={auf ? 'auge' : 'augezu'} groesse={19} />
    </button>
  );
}
// --------------------------------------------------------- Kennzahlen ----
export function gemeinsamUebrig(h: ReturnType<typeof useApp>['daten']['haushalt'], monat = heute().slice(0, 7)) {
  const fix = h.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const variabel = h.ausgaben.filter((a) => a.datum.startsWith(monat)).reduce((s, x) => s + x.betragCent, 0);
  const einzahlung = h.beitraege.reduce((s, b) => s + b.betragCent, 0);
  const einnahmen = (h.einnahmen ?? []).filter((e) => e.datum.startsWith(monat)).reduce((s, x) => s + x.betragCent, 0);
  return { fix, variabel, einzahlung, einnahmen, uebrig: einzahlung + einnahmen - fix - variabel };
}
export function privatUebrig(daten: ReturnType<typeof useApp>['daten'], monat = heute().slice(0, 7)) {
  const b = daten.privat;
  const summe = (l: { datum: string; betragCent: number }[]) => l.filter((x) => x.datum.startsWith(monat)).reduce((s, x) => s + x.betragCent, 0);
  const anteil = daten.haushalt.beitraege.find((x) => x.id === daten.personId)?.betragCent ?? 0;
  return summe(b.einnahmen) - summe(b.ausgaben) - b.fixkosten.reduce((s, f) => s + proMonat(f), 0) - anteil;
}

/** Spruch des Tages oben auf der Startseite (Einkaufsliste) */
export function Spruch() {
  const [spruch, setSpruch] = useState(spruchJetzt);
  useEffect(() => { const t = setInterval(() => setSpruch(spruchJetzt()), 60_000); return () => clearInterval(t); }, []);
  return (
    <section class="spruch-block rein" aria-label="Spruch des Tages">
      <span class="spruch-label">Unser Zuhause</span>
      <p class="spruch">{`${spruch[0]} ${spruch[1]}`.replace(/ ([–-]) /g, '\u00a0$1 ')}</p>
    </section>
  );
}

// ---------------------------------------------------------- Gemeinsam ----
export function Gemeinsam() {
  const { daten } = useApp();
  const h = daten.haushalt;
  const monat = heute().slice(0, 7);
  const g = gemeinsamUebrig(h, monat);
  const zeile = (href: string, icon: IconName, farbe: string, titel: string, unter: string, rechts?: string) => (
    <a class="menue-zeile" href={href}>
      <span class={`feld-symbol klein ${farbe}`}><Icon n={icon} groesse={19} /></span>
      <span class="feld-text"><b>{titel}</b><span>{unter}</span></span>
      {rechts && <span class="menue-wert"><G>{rechts}</G></span>}
      <Icon n="pfeil" groesse={16} />
    </a>
  );
  return (
    <>
      <div class="kopfzeile"><AugeKnopf /><div><h1>Gemeinsam</h1></div></div>
      {g.einzahlung > 0 ? (
        <a class={`konto-karte rein ${g.uebrig < 0 ? 'minus' : ''}`} href="#/gemeinsam/konto">
          <span class="lbl">Gemeinsames Konto · übrig im {monatsName(monat).split(' ')[0]}</span>
          <b><G>{euro(g.uebrig)}</G></b>
          <span class="konto-zeile"><span>Eingezahlt <G>{euro(g.einzahlung + g.einnahmen)}</G></span><span>Ausgegeben <G>{euro(g.fix + g.variabel)}</G></span></span>
        </a>
      ) : (
        <a class="konto-karte rein" href="#/gemeinsam/ausgaben">
          <span class="lbl">Im {monatsName(monat).split(' ')[0]} gemeinsam ausgegeben</span>
          <b><G>{euro(g.fix + g.variabel)}</G></b>
          <span class="konto-zeile"><span>Ausgaben <G>{euro(g.variabel)}</G></span><span>Fixkosten <G>{euro(g.fix)}</G></span>{g.einnahmen > 0 && <span>Einnahmen <G>+ {euro(g.einnahmen)}</G></span>}</span>
        </a>
      )}
      {daten.firmen.length > 1 && <Aufteilung monat={monat} />}
      <div class="karte menue-karte rein" style="animation-delay:80ms">
        {zeile('#/gemeinsam/ausgaben', 'euro', 'terra', 'Ausgaben', 'Einkauf, Haus, Sonstiges', euro(g.variabel))}
        {zeile('#/gemeinsam/fix', 'wiederholen', 'sand', 'Fixkosten', 'Miete, Strom, Versicherungen, Abos', `${euro(g.fix)} / M`)}
        {zeile('#/gemeinsam/konto', 'bank', 'gruen', 'Konto & Einzahlungen', 'Wer wie viel monatlich einzahlt', euro(g.einzahlung))}
      </div>
    </>
  );
}

/** Einkäufe werden immer halb/halb geteilt */
export const istEinkauf = (a: { kategorie?: string; art: string }) => (a.kategorie ?? a.art) === 'einkauf';
function Aufteilung({ monat }: { monat: string }) {
  const { daten } = useApp();
  const summe = daten.haushalt.ausgaben.filter((x) => x.datum.startsWith(monat) && istEinkauf(x)).reduce((s, x) => s + x.betragCent, 0);
  const je = Math.round(summe / Math.max(daten.firmen.length, 1));
  return (
    <div class="karte aufteilung-karte rein" style="animation-delay:40ms">
      <span class="lbl">Einkäufe im {monatsName(monat).split(' ')[0]} · <G>{euro(summe)}</G> · halb/halb</span>
      <div class="aufteilung-zeilen">
        {daten.firmen.map((f) => <div><span>{f.name.split(' ')[0]}</span><b><G>{euro(je)}</G></b></div>)}
      </div>
    </div>
  );
}

export function GemeinsamKonto({ Beitrag }: { Beitrag: (p: { id: string; name: string; titel: string; karte: boolean }) => preact.JSX.Element }) {
  const { daten, aktion, rueckgaengig } = useApp();
  const g = gemeinsamUebrig(daten.haushalt);
  return (
    <>
      <div class="kopfzeile"><div><a class="zurueck-link" href="#/gemeinsam"><Icon n="zurueck" groesse={16} /> Gemeinsam</a><h1>Konto & Einzahlungen</h1></div></div>
      <h3 class="ios-gruppe">Monatliche Einzahlung</h3>
      <div class="ios-liste beitraege">
        {daten.firmen.map((f) => <Beitrag id={f.id} name={f.name} titel={f.name.split(' ')[0]} karte={false} />)}
        {!daten.firmen.length && <p class="grau" style="padding:14px 20px;margin:0">Noch keine Personen angelegt.</p>}
      </div>
      <p class="hilfe">Zusammen {euro(g.einzahlung)} im Monat. Der eigene Beitrag zählt im privaten Finanzbuch automatisch als Fixkosten.</p>
      <h3 class="ios-gruppe">Einnahmen aufs gemeinsame Konto</h3>
      {(daten.haushalt.einnahmen ?? []).length ? (
        <div class="ios-liste">
          {(daten.haushalt.einnahmen ?? []).slice(0, 30).map((e) => (
            <Zeile titel={e.text} unter={datumKurz(e.datum)} rechts={`+ ${euro(e.betragCent)}`} rechtsKlasse="plus"
              onLoeschen={async () => { await aktion('', () => daten.gemeinsameEinnahmeLoeschen(e.id)); rueckgaengig(`„${e.text}“ gelöscht`, () => aktion('', () => daten.gemeinsameEinnahmeSpeichern(e))); }} />
          ))}
        </div>
      ) : <p class="leer-text">Noch keine. Über + → Einnahme → Gemeinsam.</p>}
    </>
  );
}

export function Bald({ titel, text, icon }: { titel: string; text: string; icon: IconName }) {
  return (
    <>
      <div class="kopfzeile"><div><a class="zurueck-link" href="#/gemeinsam"><Icon n="zurueck" groesse={16} /> Gemeinsam</a><h1>{titel}</h1></div></div>
      <div class="karte leer-bald">
        <span class="feld-symbol gross sand"><Icon n={icon} groesse={28} /></span>
        <b>Kommt als Nächstes</b>
        <p class="grau">{text}</p>
      </div>
    </>
  );
}

// --------------------------------------------------- Notizen & To-dos ----
function offeneNotizen(l: Notiz[]): Notiz[] {
  return l.filter((n) => !n.erledigt).sort((a, b) => (a.faellig ?? '9999').localeCompare(b.faellig ?? '9999') || b.zeit.localeCompare(a.zeit));
}
function faelligText(d: string): string {
  const t = heute();
  if (d < t) return 'überfällig';
  if (d === t) return 'heute';
  if (d === plusTage(t, 1)) return 'morgen';
  return new Date(d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
}

export function Notizen() {
  const { daten, aktion, rueckgaengig, auffrischen } = useApp();
  const [text, setText] = useState('');
  const [weg, setWeg] = useState<Record<string, true>>({});
  const feld = useRef<HTMLInputElement>(null);
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const neu = q.has('neu');
  type Liste = 'notiz' | 'aktivitaet' | 'essen';
  const [liste, setListe] = useState<Liste>(q.get('liste') === 'aktivitaeten' ? 'aktivitaet' : q.get('liste') === 'essen' ? 'essen' : 'notiz');
  const listeVon = (n: Notiz): Liste => n.liste ?? 'notiz';
  useEffect(() => { if (neu) setTimeout(() => feld.current?.focus(), 60); }, []);
  const offen = offeneNotizen(daten.haushalt.notizen).filter((n) => !weg[n.id] && listeVon(n) === liste);
  const zahl = (l: Liste) => daten.haushalt.notizen.filter((n) => !n.erledigt && listeVon(n) === l).length;
  const LISTEN: { l: Liste; text: string; platz: string; leer: string }[] = [
    { l: 'notiz', text: 'Notizen', platz: 'z. B. Müll rausbringen', leer: 'Nichts offen.' },
    { l: 'aktivitaet', text: 'Aktivitäten', platz: 'z. B. Therme, Radtour, Kino', leer: 'Noch keine Aktivitäten – was wollt ihr mal zusammen machen?' },
    { l: 'essen', text: 'Essensideen', platz: 'z. B. Lasagne, Curry', leer: 'Noch keine Essensideen – was wollt ihr mal kochen?' },
  ];
  const aktiv = LISTEN.find((x) => x.l === liste)!;
  const hinzu = async () => {
    const t = text.trim();
    if (!t) return;
    const n: Notiz = { id: neueId(), text: t, erledigt: false, von: daten.person || undefined, zeit: new Date().toISOString(), ...(liste !== 'notiz' ? { liste } : {}) };
    setText('');
    await aktion('', () => daten.notizenAendern('neu', (l) => [n, ...l]));
  };
  const abhaken = async (n: Notiz) => {
    setWeg((x) => ({ ...x, [n.id]: true }));
    rueckgaengig(`„${n.text}“ erledigt`, () => aktion('', () => daten.notizenAendern('zurück', (l) => [n, ...l.filter((x) => x.id !== n.id)])));
    await aktion('', () => daten.notizenAendern('erledigt', (l) => l.filter((x) => x.id !== n.id)));
    setWeg((x) => { const y = { ...x }; delete y[n.id]; return y; });
  };
  return (
    <ZiehenZumAktualisieren onAktualisieren={auffrischen}>
    <div style="max-width:640px">
      <div class="kopfzeile"><div><h1>Notizen</h1></div></div>
      <div class="reiter3 drei notiz-reiter" role="tablist">
        {LISTEN.map((x) => <button type="button" role="tab" aria-selected={liste === x.l} class={liste === x.l ? 'an' : ''} onClick={() => { setListe(x.l); setText(''); }}>{x.text}{zahl(x.l) ? ` · ${zahl(x.l)}` : ''}</button>)}
      </div>
      <form class="karte eingabe-karte" onSubmit={(e) => { e.preventDefault(); hinzu(); }}>
        <div style="display:flex;gap:10px">
          <input ref={feld} type="text" enterKeyHint="done" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder={aktiv.platz} style="flex:1" aria-label={`Neu: ${aktiv.text}`} />
        </div>
      </form>
      {!offen.length && <p class="leer-text">{aktiv.leer}</p>}
      <AbhakListe eintraege={offen} onAbhaken={abhaken}
        neben={(n) => <>{n.von && <span class="grau klein">{n.von.split(' ')[0]}</span>}{n.faellig && <span class={`faellig ${n.faellig <= heute() ? 'warn' : ''}`}>{faelligText(n.faellig)}</span>}</>}
        aktionen={(n) => [{ text: 'Nach oben', fn: () => aktion('', () => daten.notizenAendern('nach oben', (l) => [...l.filter((x) => x.id === n.id).map((x) => ({ ...x, zeit: new Date().toISOString() })), ...l.filter((x) => x.id !== n.id)])) }, { text: 'Erledigt', fn: () => abhaken(n) }]} />
    </div>
    </ZiehenZumAktualisieren>
  );
}

// ------------------------------------------------------ Schnell-Eintragen ----
/** Kategorie im Schnell-Eintragen → Art bzw. Kategorie in den bestehenden Büchern */
const ZU_HAUS_ART: Record<string, AusgabeArt> = { einkauf: 'einkauf', haushalt: 'haus' };
const ZU_PRIVAT: Record<string, string> = { einkauf: 'lebensmittel', tanken: 'auto', haushalt: 'haushalt', freizeit: 'freizeit', sonstiges: 'sonstiges' };
const EINNAHME_CHIPS = EINNAHME_KATEGORIEN;

export function SchnellBlatt({ schliessen }: { schliessen: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [art, setArt] = useState<'ausgabe' | 'einnahme'>('ausgabe');
  const [betrag, setBetrag] = useState('');
  const [kat, setKat] = useState('einkauf');
  const [notiz, setNotiz] = useState('');
  const [wo, setWo] = useState<'gemeinsam' | 'privat'>('gemeinsam');
  const tag = heute();
  const betragFeld = useRef<HTMLInputElement>(null);
  useEffect(() => { setTimeout(() => betragFeld.current?.focus(), 80); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && schliessen(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const gemeinsam = wo === 'gemeinsam';
  // Nach unten ziehen schließt das Fenster
  const [zug, setZug] = useState(0);
  const zugStart = useRef<number | null>(null);
  const zugWeg = useRef(0);
  const kats = art === 'einnahme' ? EINNAHME_CHIPS : GELD_KATEGORIEN;

  const speichern = () => {
    let cent: number;
    try { cent = Math.abs(euroZuCent(betrag)); } catch (e) { return melde('fehler', (e as Error).message); }
    if (!cent) return melde('fehler', 'Bitte einen Betrag eingeben.');
    const katText = kats.find((k) => k.wert === kat)?.text ?? 'Sonstiges';
    const text = notiz.trim() || katText;
    // Sofort schließen, im Hintergrund speichern – kein Warten
    tippen(15);
    schliessen();
    aktion('', async () => {
      if (art === 'einnahme' && gemeinsam) await daten.gemeinsameEinnahmeSpeichern({ id: neueId(), datum: tag, betragCent: cent, text, kategorie: kat, wer: daten.person || undefined });
      else if (art === 'einnahme') await daten.privatBuchungSpeichern('einnahme', { id: neueId(), datum: tag, betragCent: cent, text, kategorie: kat });
      else if (gemeinsam) await daten.haushaltAusgabeSpeichern({ id: neueId(), datum: tag, betragCent: cent, wofuer: text, art: ZU_HAUS_ART[kat] ?? 'sonstiges', kategorie: kat, wer: daten.person || undefined });
      else await daten.privatBuchungSpeichern('ausgabe', { id: neueId(), datum: tag, betragCent: cent, text, kategorie: ZU_PRIVAT[kat] ?? 'sonstiges' });
      return true;
    }).then((ok) => { if (ok !== undefined) melde('ok', `${euro(cent)} ${art === 'einnahme' ? 'Einnahme ' : ''}${gemeinsam ? 'gemeinsam' : 'privat'} gespeichert.`); });
  };

  return (
    <>
      <div class="schleier an" onClick={schliessen} />
      <form class="schnellblatt" aria-label="Einnahme oder Ausgabe eintragen" onSubmit={(e) => { e.preventDefault(); speichern(); }}
        style={zug ? { transform: `translate(-50%, ${zug}px)`, transition: 'none' } : undefined}
        onTouchStart={(e) => { const z = e.target as HTMLElement; zugStart.current = z.closest('input,button,label') ? null : e.touches[0].clientY; }}
        onTouchMove={(e) => { if (zugStart.current === null) return; zugWeg.current = Math.max(0, e.touches[0].clientY - zugStart.current); setZug(zugWeg.current); }}
        onTouchEnd={() => { if (zugStart.current === null) return; zugStart.current = null; if (zugWeg.current > 100) schliessen(); else setZug(0); zugWeg.current = 0; }}>
        <span class="griff" />
        <div class="reiter3 zwei" role="tablist">
          <button type="button" role="tab" aria-selected={art === 'ausgabe'} class={art === 'ausgabe' ? 'an' : ''} onClick={() => { setArt('ausgabe'); setKat('einkauf'); }}>Ausgabe</button>
          <button type="button" role="tab" aria-selected={art === 'einnahme'} class={art === 'einnahme' ? 'an' : ''} onClick={() => { setArt('einnahme'); setKat('gehalt'); }}>Einnahme</button>
        </div>
        <div class="gross-betrag">
          <input ref={betragFeld} type="text" inputMode="decimal" value={betrag} placeholder="0,00" aria-label="Betrag in Euro" onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} />
          <span>€</span>
        </div>
        <div class="segment2 wo-wahl">
          <button type="button" class={wo === 'gemeinsam' ? 'an' : ''} onClick={() => setWo('gemeinsam')}><Icon n="gemeinsam" groesse={16} /> Gemeinsam</button>
          <button type="button" class={wo === 'privat' ? 'an' : ''} onClick={() => setWo('privat')}><Icon n="person" groesse={16} /> Privat</button>
        </div>
        <div class={`kat-reihe n${kats.length}`} role="radiogroup" aria-label="Kategorie">
          {kats.map((k) => <button type="button" role="radio" aria-checked={kat === k.wert} class={kat === k.wert ? 'an' : ''} onClick={() => setKat(k.wert)}>{k.text}</button>)}
        </div>
        <input class="schnell-text" type="text" value={notiz} onInput={(e) => setNotiz((e.target as HTMLInputElement).value)} placeholder="Notiz (freiwillig), z. B. Rewe" aria-label="Notiz" />
        {art === 'ausgabe' && gemeinsam && kat === 'einkauf' && <p class="schnell-info">Einkäufe werden automatisch halb/halb geteilt.</p>}
        <div class="schnell-aktionen">
          <button class="knopf gross" style="flex:1;justify-content:center">Speichern</button>
          {art === 'ausgabe' && <BelegSchnell ziel={wo === 'gemeinsam' ? '/gemeinsam/ausgaben?neu=1&foto=1' : '/privat/ausgaben?neu=1&foto=1'} nurSymbol />}
        </div>
      </form>
    </>
  );
}
