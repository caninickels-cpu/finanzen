/**
 * Zuhause: Startseite (Spruch + vier Felder), Gemeinsam, Notizen & To-dos und das Schnell-Eintragen.
 * Beträge sind auf der Startseite verborgen, bis man das Auge antippt (Privatsphäre unterwegs).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { GELD_KATEGORIEN, anteileVon, monatsName, proMonat, type AusgabeArt } from '../kern/haushalt';
import { heute, neueId, plusTage, type Notiz } from '../speicher/daten';
import { Icon, type IconName } from '../icons';
import { BelegSchnell } from './belegfeld';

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
  return { fix, variabel, einzahlung, uebrig: einzahlung - fix - variabel };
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
      <div class="kopfzeile"><AugeKnopf /><div><h1>Gemeinsam</h1><p class="unter">Alles, was euch beiden gehört</p></div></div>
      <a class={`konto-karte rein ${g.uebrig < 0 && g.einzahlung ? 'minus' : ''}`} href="#/gemeinsam/ausgaben">
        <span class="lbl">Gemeinsames Konto · übrig im {monatsName(monat).split(' ')[0]}</span>
        <b><G>{g.einzahlung ? euro(g.uebrig) : euro(-(g.fix + g.variabel))}</G></b>
        <span class="konto-zeile"><span>Einzahlungen <G>{euro(g.einzahlung)}</G></span><span>Fixkosten <G>− {euro(g.fix)}</G></span><span>Ausgaben <G>− {euro(g.variabel)}</G></span></span>
      </a>
      {daten.firmen.length > 1 && <Aufteilung monat={monat} />}
      <div class="karte menue-karte rein" style="animation-delay:80ms">
        {zeile('#/gemeinsam/ausgaben', 'euro', 'terra', 'Ausgaben', 'Einkauf, Haus, Sonstiges', euro(g.variabel))}
        {zeile('#/gemeinsam/fix', 'wiederholen', 'sand', 'Fixkosten', 'Miete, Strom, Versicherungen, Abos', `${euro(g.fix)} / M`)}
        {zeile('#/gemeinsam/konto', 'bank', 'gruen', 'Konto & Einzahlungen', 'Wer wie viel monatlich einzahlt', euro(g.einzahlung))}
      </div>
    </>
  );
}

/** Wer von den gemeinsamen Ausgaben im Monat welchen Teil zahlt */
function Aufteilung({ monat }: { monat: string }) {
  const { daten } = useApp();
  const ids = daten.firmen.map((f) => f.id);
  const summe: Record<string, number> = Object.fromEntries(ids.map((i) => [i, 0]));
  for (const a of daten.haushalt.ausgaben.filter((x) => x.datum.startsWith(monat)))
    for (const [p, c] of Object.entries(anteileVon(a, ids))) summe[p] = (summe[p] ?? 0) + c;
  return (
    <div class="karte aufteilung-karte rein" style="animation-delay:40ms">
      <span class="lbl">Aufteilung der Ausgaben im {monatsName(monat).split(' ')[0]}</span>
      <div class="aufteilung-zeilen">
        {daten.firmen.map((f) => <div><span>{f.name.split(' ')[0]} zahlt</span><b><G>{euro(summe[f.id] ?? 0)}</G></b></div>)}
      </div>
    </div>
  );
}

export function GemeinsamKonto({ Beitrag }: { Beitrag: (p: { id: string; name: string; titel: string; karte: boolean }) => preact.JSX.Element }) {
  const { daten } = useApp();
  const g = gemeinsamUebrig(daten.haushalt);
  return (
    <>
      <div class="kopfzeile"><div><a class="zurueck-link" href="#/gemeinsam"><Icon n="zurueck" groesse={16} /> Gemeinsam</a><h1>Konto & Einzahlungen</h1><p class="unter">Was jeden Monat aufs gemeinsame Konto geht</p></div></div>
      <div class="karte" style="padding:8px 0">
        {daten.firmen.map((f) => <Beitrag id={f.id} name={f.name} titel={f.name.split(' ')[0]} karte={false} />)}
        {!daten.firmen.length && <p class="grau" style="padding:14px 20px;margin:0">Noch keine Personen angelegt.</p>}
      </div>
      <p class="hilfe">Zusammen {euro(g.einzahlung)} im Monat. Der eigene Beitrag zählt im privaten Finanzbuch automatisch als Fixkosten.</p>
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
  const { daten, aktion, melde } = useApp();
  const [text, setText] = useState('');
  const [weg, setWeg] = useState<Record<string, true>>({});
  const [zuletzt, setZuletzt] = useState<Notiz | null>(null);
  const feld = useRef<HTMLInputElement>(null);
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const neu = q.has('neu');
  const [liste, setListe] = useState<'notiz' | 'aktivitaet'>(q.get('liste') === 'aktivitaeten' ? 'aktivitaet' : 'notiz');
  const istAkt = liste === 'aktivitaet';
  useEffect(() => { if (neu) setTimeout(() => feld.current?.focus(), 60); }, []);
  useEffect(() => { if (!zuletzt) return; const t = setTimeout(() => setZuletzt(null), 5000); return () => clearTimeout(t); }, [zuletzt]);
  const offen = offeneNotizen(daten.haushalt.notizen).filter((n) => !weg[n.id] && (n.liste === 'aktivitaet') === istAkt);
  const zahl = (akt: boolean) => daten.haushalt.notizen.filter((n) => !n.erledigt && (n.liste === 'aktivitaet') === akt).length;
  const hinzu = async () => {
    const t = text.trim();
    if (!t) return;
    const n: Notiz = { id: neueId(), text: t, erledigt: false, von: daten.person || undefined, zeit: new Date().toISOString(), ...(istAkt ? { liste: 'aktivitaet' as const } : {}) };
    setText('');
    await aktion('', () => daten.notizenAendern('neu', (l) => [n, ...l]));
  };
  const abhaken = async (n: Notiz) => {
    setWeg((x) => ({ ...x, [n.id]: true })); setZuletzt(n);
    await aktion('', () => daten.notizenAendern('erledigt', (l) => l.filter((x) => x.id !== n.id)));
    setWeg((x) => { const y = { ...x }; delete y[n.id]; return y; });
  };
  return (
    <div style="max-width:640px">
      <div class="kopfzeile"><div><h1>Notizen</h1><p class="unter">Für euch beide – eintragen, abhaken, fertig</p></div></div>
      <div class="reiter3 zwei notiz-reiter" role="tablist">
        <button type="button" role="tab" aria-selected={!istAkt} class={!istAkt ? 'an' : ''} onClick={() => { setListe('notiz'); setText(''); }}>Notizen{zahl(false) ? ` · ${zahl(false)}` : ''}</button>
        <button type="button" role="tab" aria-selected={istAkt} class={istAkt ? 'an' : ''} onClick={() => { setListe('aktivitaet'); setText(''); }}>Aktivitäten{zahl(true) ? ` · ${zahl(true)}` : ''}</button>
      </div>
      <form class="karte eingabe-karte" onSubmit={(e) => { e.preventDefault(); hinzu(); }}>
        <div style="display:flex;gap:10px">
          <input ref={feld} type="text" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder={istAkt ? 'z. B. Therme, Radtour, Kino' : 'z. B. Müll rausbringen'} style="flex:1" aria-label={istAkt ? 'Neue Aktivität' : 'Neue Notiz'} />
          <button class="knopf" disabled={!text.trim()} aria-label="Hinzufügen"><Icon n="plus" groesse={18} /></button>
        </div>
      </form>
      {!offen.length && <p class="leer-text">{istAkt ? 'Noch keine Aktivitäten – was wollt ihr mal zusammen machen?' : 'Nichts offen.'}</p>}
      <div class="karte" style="padding:6px 0" hidden={!offen.length}>
        {offen.map((n) => (
          <label class="check einkauf">
            <input type="checkbox" checked={false} onChange={() => abhaken(n)} />
            <span style="flex:1">{n.text}{n.von && <span class="grau klein"> · {n.von.split(' ')[0]}</span>}</span>
            {n.faellig && <span class={`faellig ${n.faellig <= heute() ? 'warn' : ''}`}>{faelligText(n.faellig)}</span>}
          </label>
        ))}
      </div>
      {zuletzt && (
        <div class="karte rueck-karte">
          <span style="flex:1">„{zuletzt.text}“ erledigt</span>
          <button class="knopf zweit klein-knopf" onClick={async () => { const z = zuletzt; setZuletzt(null); if (await aktion('', () => daten.notizenAendern('zurück', (l) => [z, ...l.filter((x) => x.id !== z.id)]))) melde('ok', 'Wieder da.'); }}>Rückgängig</button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------ Schnell-Eintragen ----
/** Kategorie im Schnell-Eintragen → Art bzw. Kategorie in den bestehenden Büchern */
const ZU_HAUS_ART: Record<string, AusgabeArt> = { einkauf: 'einkauf', haushalt: 'haus' };
const ZU_PRIVAT: Record<string, string> = { einkauf: 'lebensmittel', tanken: 'auto', haushalt: 'haushalt', freizeit: 'freizeit', sonstiges: 'sonstiges' };
const EINNAHME_CHIPS = [{ wert: 'gehalt', text: 'Gehalt' }, { wert: 'erstattung', text: 'Erstattung' }, { wert: 'kindergeld', text: 'Kindergeld' }, { wert: 'sonstiges', text: 'Sonstiges' }];

export function SchnellBlatt({ schliessen }: { schliessen: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [art, setArt] = useState<'ausgabe' | 'einnahme'>('ausgabe');
  const [betrag, setBetrag] = useState('');
  const [kat, setKat] = useState('einkauf');
  const [notiz, setNotiz] = useState('');
  const [wo, setWo] = useState<'gemeinsam' | 'privat'>('gemeinsam');
  const personen = daten.firmen.map((f) => ({ id: f.id, name: f.name.split(' ')[0] }));
  const [teilung, setTeilung] = useState<string>('halb'); // 'halb' oder Person-ID
  const [tag, setTag] = useState(heute());
  const betragFeld = useRef<HTMLInputElement>(null);
  useEffect(() => { setTimeout(() => betragFeld.current?.focus(), 80); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && schliessen(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const gemeinsam = art === 'ausgabe' && wo === 'gemeinsam';
  const kats = art === 'einnahme' ? EINNAHME_CHIPS : GELD_KATEGORIEN;

  const speichern = () => {
    let cent: number;
    try { cent = Math.abs(euroZuCent(betrag)); } catch (e) { return melde('fehler', (e as Error).message); }
    if (!cent) return melde('fehler', 'Bitte einen Betrag eingeben.');
    const katText = kats.find((k) => k.wert === kat)?.text ?? 'Sonstiges';
    const text = notiz.trim() || katText;
    const anteile = gemeinsam
      ? (teilung === 'halb' ? anteileVon({ betragCent: cent }, personen.map((p) => p.id)) : { [teilung]: cent })
      : undefined;
    // Sofort schließen, im Hintergrund speichern – kein Warten
    schliessen();
    aktion('', async () => {
      if (art === 'einnahme') await daten.privatBuchungSpeichern('einnahme', { id: neueId(), datum: tag, betragCent: cent, text, kategorie: kat });
      else if (gemeinsam) await daten.haushaltAusgabeSpeichern({ id: neueId(), datum: tag, betragCent: cent, wofuer: text, art: ZU_HAUS_ART[kat] ?? 'sonstiges', kategorie: kat, anteile, wer: daten.person || undefined });
      else await daten.privatBuchungSpeichern('ausgabe', { id: neueId(), datum: tag, betragCent: cent, text, kategorie: ZU_PRIVAT[kat] ?? 'sonstiges' });
      return true;
    }).then((ok) => { if (ok !== undefined) melde('ok', `${euro(cent)} ${art === 'einnahme' ? 'Einnahme' : gemeinsam ? 'gemeinsam' : 'privat'} gespeichert.`); });
  };

  return (
    <>
      <div class="schleier an" onClick={schliessen} />
      <form class="schnellblatt" aria-label="Einnahme oder Ausgabe eintragen" onSubmit={(e) => { e.preventDefault(); speichern(); }}>
        <span class="griff" />
        <div class="reiter3 zwei" role="tablist">
          <button type="button" role="tab" aria-selected={art === 'ausgabe'} class={art === 'ausgabe' ? 'an' : ''} onClick={() => { setArt('ausgabe'); setKat('einkauf'); }}>Ausgabe</button>
          <button type="button" role="tab" aria-selected={art === 'einnahme'} class={art === 'einnahme' ? 'an' : ''} onClick={() => { setArt('einnahme'); setKat('gehalt'); }}>Einnahme</button>
        </div>
        <div class="gross-betrag">
          <input ref={betragFeld} type="text" inputMode="decimal" value={betrag} placeholder="0,00" aria-label="Betrag in Euro" onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} />
          <span>€</span>
        </div>
        <div class="chips-zeile kat" role="radiogroup" aria-label="Kategorie">
          {kats.map((k) => <button type="button" role="radio" aria-checked={kat === k.wert} class={`chip ${kat === k.wert ? 'an' : ''}`} onClick={() => setKat(k.wert)}>{k.text}</button>)}
        </div>
        <input class="schnell-text" type="text" value={notiz} onInput={(e) => setNotiz((e.target as HTMLInputElement).value)} placeholder="Notiz (freiwillig), z. B. Rewe" aria-label="Notiz" />
        <div class="schnell-optionen">
          {art === 'ausgabe' ? (
            <div class="segment2">
              <button type="button" class={wo === 'gemeinsam' ? 'an' : ''} onClick={() => setWo('gemeinsam')}><Icon n="gemeinsam" groesse={16} /> Gemeinsam</button>
              <button type="button" class={wo === 'privat' ? 'an' : ''} onClick={() => setWo('privat')}><Icon n="person" groesse={16} /> Privat</button>
            </div>
          ) : <span class="schnell-hinweis"><Icon n="person" groesse={15} /> ins private Finanzbuch</span>}
          <label class="tag-knopf">
            {tag === heute() ? 'Heute' : new Date(tag + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}
            <input type="date" value={tag} onInput={(e) => setTag((e.target as HTMLInputElement).value || heute())} aria-label="Datum ändern" />
          </label>
        </div>
        {gemeinsam && personen.length > 1 && (
          <div class="aufteilung">
            <span class="aufteilung-lbl">Aufteilen</span>
            <div class="segment2">
              <button type="button" class={teilung === 'halb' ? 'an' : ''} onClick={() => setTeilung('halb')}>Halb/halb</button>
              {personen.map((p) => <button type="button" class={teilung === p.id ? 'an' : ''} onClick={() => setTeilung(p.id)}>Nur {p.name}</button>)}
            </div>
          </div>
        )}
        <div class="schnell-aktionen">
          <button class="knopf gross" style="flex:1;justify-content:center">Speichern</button>
          {art === 'ausgabe' && <BelegSchnell ziel={wo === 'gemeinsam' ? '/gemeinsam/ausgaben?neu=1&foto=1' : '/privat/ausgaben?neu=1&foto=1'} nurSymbol />}
        </div>
      </form>
    </>
  );
}
