/**
 * Zuhause: Startseite (Spruch + vier Felder), Gemeinsam, Notizen & To-dos und das Schnell-Eintragen.
 * Beträge sind auf der Startseite verborgen, bis man das Auge antippt (Privatsphäre unterwegs).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { monatsName, proMonat, type AusgabeArt } from '../kern/haushalt';
import { AUSGABE_KATEGORIEN, privatKategorie } from '../kern/privat';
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
      <div class="karte menue-karte rein" style="animation-delay:80ms">
        {zeile('#/gemeinsam/ausgaben', 'euro', 'terra', 'Ausgaben', 'Einkauf, Haus, Sonstiges', euro(g.variabel))}
        {zeile('#/gemeinsam/fix', 'wiederholen', 'sand', 'Fixkosten', 'Miete, Strom, Versicherungen, Abos', `${euro(g.fix)} / M`)}
        {zeile('#/gemeinsam/konto', 'bank', 'gruen', 'Konto & Einzahlungen', 'Wer wie viel monatlich einzahlt', euro(g.einzahlung))}
      </div>
    </>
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
  const neu = new URLSearchParams(location.hash.split('?')[1] ?? '').has('neu');
  useEffect(() => { if (neu) setTimeout(() => feld.current?.focus(), 60); }, []);
  useEffect(() => { if (!zuletzt) return; const t = setTimeout(() => setZuletzt(null), 5000); return () => clearTimeout(t); }, [zuletzt]);
  const offen = offeneNotizen(daten.haushalt.notizen).filter((n) => !weg[n.id]);
  const hinzu = async () => {
    const t = text.trim();
    if (!t) return;
    const n: Notiz = { id: neueId(), text: t, erledigt: false, von: daten.person || undefined, zeit: new Date().toISOString() };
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
      <div class="kopfzeile"><div><h1>Notizen & To-dos</h1><p class="unter">Für euch beide – eintragen, abhaken, fertig</p></div></div>
      <form class="karte eingabe-karte" onSubmit={(e) => { e.preventDefault(); hinzu(); }}>
        <div style="display:flex;gap:10px">
          <input ref={feld} type="text" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder="z. B. Müll rausbringen" style="flex:1" aria-label="Neue Notiz" />
          <button class="knopf" disabled={!text.trim()} aria-label="Hinzufügen"><Icon n="plus" groesse={18} /></button>
        </div>
      </form>
      {!offen.length && <p class="leer-text">Nichts offen.</p>}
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
type Reiter = 'ausgabe' | 'einnahme' | 'einkauf' | 'notiz';
/** Zuhause-Art aus dem Text raten: Lebensmittel → Einkauf, Baumarkt/Handwerker → Haus, sonst Sonstiges */
function hausArt(text: string, kat: string): AusgabeArt {
  if (/baumarkt|obi|hornbach|bauhaus|toom|handwerk|reparatur|garten|möbel|ikea|strom|wasser|heizung/i.test(text)) return 'haus';
  return kat === 'lebensmittel' ? 'einkauf' : 'sonstiges';
}

export function SchnellBlatt({ schliessen }: { schliessen: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [reiter, setReiter] = useState<Reiter>('ausgabe');
  const [betrag, setBetrag] = useState('');
  const [text, setText] = useState('');
  const [wo, setWo] = useState<'zuhause' | 'privat'>('zuhause');
  const [tag, setTag] = useState(heute());
  const betragFeld = useRef<HTMLInputElement>(null);
  const textFeld = useRef<HTMLInputElement>(null);
  const mitBetrag = reiter === 'ausgabe' || reiter === 'einnahme';
  useEffect(() => { setTimeout(() => (mitBetrag ? betragFeld : textFeld).current?.focus(), 80); }, [reiter]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && schliessen(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);


  const speichern = async () => {
    const t = text.trim();
    if (reiter === 'einkauf') {
      if (!t) return;
      if (await aktion('', () => daten.einkaufAendern('hinzugefügt', (l) => [{ id: neueId(), text: t, erledigt: false, von: daten.person || undefined, zeit: new Date().toISOString() }, ...l]))) {
        melde('ok', `„${t}“ steht auf der Einkaufsliste.`); setText(''); textFeld.current?.focus();
      }
      return;
    }
    if (reiter === 'notiz') {
      if (!t) return;
      if (await aktion('', () => daten.notizenAendern('neu', (l) => [{ id: neueId(), text: t, erledigt: false, von: daten.person || undefined, zeit: new Date().toISOString() }, ...l]))) {
        melde('ok', 'Notiz gespeichert.'); schliessen();
      }
      return;
    }
    let cent: number;
    try { cent = Math.abs(euroZuCent(betrag)); } catch (e) { return melde('fehler', (e as Error).message); }
    if (!cent) return melde('fehler', 'Bitte einen Betrag eingeben.');
    if (!t) return melde('fehler', reiter === 'einnahme' ? 'Bitte angeben, woher.' : 'Bitte angeben, wofür.');
    if (reiter === 'einnahme') {
      const ok = await aktion('Speichere …', async () => { await daten.privatBuchungSpeichern('einnahme', { id: neueId(), datum: tag, betragCent: cent, text: t, kategorie: /gehalt|lohn/i.test(t) ? 'gehalt' : 'sonstiges' }); return true; });
      if (ok) { melde('ok', `${euro(cent)} Einnahme eingetragen (privat).`); schliessen(); }
      return;
    }
    const kat = privatKategorie(t) ?? 'sonstiges';
    const ok = await aktion('Speichere …', async () => {
      if (wo === 'zuhause') await daten.haushaltAusgabeSpeichern({ id: neueId(), datum: tag, betragCent: cent, wofuer: t, art: hausArt(t, kat), wer: daten.person || undefined });
      else await daten.privatBuchungSpeichern('ausgabe', { id: neueId(), datum: tag, betragCent: cent, text: t, kategorie: AUSGABE_KATEGORIEN.some((k) => k.wert === kat) ? kat : 'sonstiges' });
      return true;
    });
    if (ok) { melde('ok', `${euro(cent)} ${wo === 'zuhause' ? 'gemeinsam' : 'privat'} eingetragen.`); schliessen(); }
  };

  return (
    <>
      <div class="schleier an" onClick={schliessen} />
      <form class="schnellblatt" aria-label="Schnell eintragen" onSubmit={(e) => { e.preventDefault(); speichern(); }}>
        <span class="griff" />
        <div class="reiter3" role="tablist">
          {(['ausgabe', 'einnahme', 'einkauf', 'notiz'] as Reiter[]).map((r) => (
            <button type="button" role="tab" aria-selected={reiter === r} class={reiter === r ? 'an' : ''} onClick={() => { setReiter(r); setText(''); }}>
              {{ ausgabe: 'Ausgabe', einnahme: 'Einnahme', einkauf: 'Einkauf', notiz: 'Notiz' }[r]}
            </button>
          ))}
        </div>
        {mitBetrag && (
          <div class="gross-betrag">
            <input ref={betragFeld} type="text" inputMode="decimal" value={betrag} placeholder="0,00" aria-label="Betrag in Euro" onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} />
            <span>€</span>
          </div>
        )}
        <input ref={textFeld} class="schnell-text" type="text" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)}
          placeholder={reiter === 'ausgabe' ? 'Wofür? z. B. Rewe, Tanken' : reiter === 'einnahme' ? 'Woher? z. B. Gehalt' : reiter === 'einkauf' ? 'Was fehlt? z. B. Hafermilch' : 'Notiz oder To-do …'} aria-label="Text" />
        {mitBetrag && (
          <div class="schnell-optionen">
            {reiter === 'ausgabe' ? (
              <div class="segment2">
                <button type="button" class={wo === 'zuhause' ? 'an' : ''} onClick={() => setWo('zuhause')}><Icon n="gemeinsam" groesse={16} /> Gemeinsam</button>
                <button type="button" class={wo === 'privat' ? 'an' : ''} onClick={() => setWo('privat')}><Icon n="person" groesse={16} /> Privat</button>
              </div>
            ) : <span class="schnell-hinweis"><Icon n="person" groesse={15} /> ins private Finanzbuch</span>}
            <label class="tag-knopf">
              {tag === heute() ? 'Heute' : new Date(tag + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}
              <input type="date" value={tag} onInput={(e) => setTag((e.target as HTMLInputElement).value || heute())} aria-label="Datum ändern" />
            </label>
          </div>
        )}
        <div class="schnell-aktionen">
          <button class="knopf gross" style="flex:1;justify-content:center">{reiter === 'einkauf' ? 'Auf die Liste' : 'Speichern'}</button>
          {mitBetrag && reiter === 'ausgabe' && <BelegSchnell ziel={wo === 'zuhause' ? '/gemeinsam/ausgaben?neu=1&foto=1' : '/privat/ausgaben?neu=1&foto=1'} nurSymbol />}
        </div>
      </form>
    </>
  );
}
