import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import {
  AUSGABE_ARTEN, FIX_GRUPPEN, INTERVALLE, monatsName, monatVerschieben, proMonat,
  type AusgabeArt, type Fixkosten, type FixGruppe, type Intervall,
} from '../kern/haushalt';
import { heute, neueId } from '../speicher/daten';
import type { EinkaufEintrag } from '../kern/haushalt';
import { Icon } from '../icons';
import { Zeile, datumKurz } from '../ui';
import { BelegFeld } from './belegfeld';
import { BeitragZeile } from './privat';
import { Spruch } from './zuhause';
import { GELD_KATEGORIEN } from '../kern/haushalt';

const katVon = (x: { kategorie?: string; art: string }) => x.kategorie ?? (x.art === 'haus' ? 'haushalt' : x.art);

/** Schlanke Monatsauswahl: ‹ Januar 2027 › */
export function MonatsWahl({ monat, setMonat, summe }: { monat: string; setMonat: (m: string) => void; summe?: number }) {
  return (
    <div class="monatswahl">
      <button type="button" onClick={() => setMonat(monatVerschieben(monat, -1))} aria-label="Vormonat"><Icon n="zurueck" groesse={17} /></button>
      <b>{monatsName(monat)}{summe !== undefined && <span> · {euro(summe)}</span>}</b>
      <button type="button" onClick={() => setMonat(monatVerschieben(monat, 1))} aria-label="Nächster Monat"><Icon n="pfeil" groesse={17} /></button>
    </div>
  );
}

function teilungText(a: { kategorie?: string; art: string }, personen: unknown[]): string {
  return personen.length > 1 && (a.kategorie ?? a.art) === 'einkauf' ? 'halb/halb' : '';
}

const neuGewuenscht = () => new URLSearchParams(location.hash.split('?')[1] ?? '').has('neu');
/** Feld beim Öffnen fokussieren (z. B. nach Tipp auf „+“) */
function useFokus<T extends HTMLElement>(an: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => { if (an) setTimeout(() => ref.current?.focus(), 60); }, [an]);
  return ref;
}

export function Haushalt({ reiter }: { reiter?: string }) {
  if (reiter === 'einkauf') return <><Spruch /><h2 class="liste-titel">Einkaufsliste</h2><Einkaufsliste /></>;
  if (reiter === 'monat') return <><ZurueckGemeinsam /><Monat /></>;
  return <><ZurueckGemeinsam /><ZuhauseFix /></>;
}
const ZurueckGemeinsam = () => <a class="zurueck-link" href="#/gemeinsam"><Icon n="zurueck" groesse={16} /> Gemeinsam</a>;

function Kopf({ titel, unter, rechts }: { titel: string; unter?: string; rechts?: preact.ComponentChildren }) {
  return <div class="kopfzeile"><div><h1>{titel}</h1>{unter && <p class="unter">{unter}</p>}</div>{rechts && <div class="rechts">{rechts}</div>}</div>;
}

function Einkaufsliste() {
  const { daten, aktion, melde, version, neu: aktualisieren } = useApp();
  // Sofort anzeigen, im Hintergrund speichern
  const [wartend, setWartend] = useState<EinkaufEintrag[]>([]);
  const liste = useMemo(() => [...wartend.filter((w) => !daten.haushalt.einkauf.some((e) => e.id === w.id)), ...daten.haushalt.einkauf], [wartend, daten.haushalt.einkauf, version]);
  const [text, setText] = useState('');
  const feld = useFokus<HTMLInputElement>(neuGewuenscht());
  // Abgehakte Einträge verschwinden sofort und werden im Hintergrund gelöscht
  const [weg, setWeg] = useState<Record<string, true>>({});
  const [zuletzt, setZuletzt] = useState<EinkaufEintrag | null>(null);
  const offen = useMemo(() => liste.filter((e) => !e.erledigt && !weg[e.id]), [liste, weg]);

  useEffect(() => {
    if (!zuletzt) return;
    const t = setTimeout(() => setZuletzt(null), 5000);
    return () => clearTimeout(t);
  }, [zuletzt]);

  const hinzufuegen = async (texte: string[]) => {
    const neue = texte.map((t) => t.replace(/^[\s\-*•☐☑✓✔□■▢]+/u, '').trim()).filter(Boolean);
    if (!neue.length) return;
    const eintraege: EinkaufEintrag[] = neue.map((t) => ({ id: neueId(), text: t, erledigt: false, zeit: new Date().toISOString() }));
    setWartend((w) => [...eintraege, ...w]);
    await aktion('', () => daten.einkaufAendern(`${neue.length} hinzugefügt`, (l) => [...eintraege, ...l.filter((x) => !eintraege.some((e) => e.id === x.id))]));
    setWartend((w) => w.filter((x) => !eintraege.some((e) => e.id === x.id)));
  };

  const abhaken = async (id: string) => {
    const e = liste.find((x) => x.id === id);
    if (!e) return;
    setWeg((x) => ({ ...x, [id]: true }));
    setZuletzt(e);
    await aktion('', () => daten.einkaufAendern(`„${e.text}“ abgehakt`, (l) => l.filter((x) => x.id !== id && !x.erledigt)));
    setWeg((x) => { const y = { ...x }; delete y[id]; return y; });
  };
  const rueckgaengig = async () => {
    const e = zuletzt;
    if (!e) return;
    setZuletzt(null);
    await hinzufuegen([e.text]);
  };

  return (
    <div style="max-width:640px">
      <form class="karte" style="display:flex;gap:10px;padding:14px" onSubmit={async (e) => { e.preventDefault(); const t = text; setText(''); await hinzufuegen([t]); }}>
        <input type="text" enterKeyHint="done" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder="Was fehlt? z. B. Hafermilch" style="flex:1" aria-label="Neuer Artikel" ref={feld} />
      </form>
      {offen.length === 0 && <p class="leer-text">Alles da.</p>}
      <div class="karte" style="padding:6px 0" hidden={!offen.length}>
        {offen.map((e) => (
          <label class="check einkauf">
            <input type="checkbox" checked={false} onChange={() => abhaken(e.id)} />
            <span style="flex:1">{e.text}</span>
          </label>
        ))}
      </div>
      {zuletzt && (
        <div class="karte" style="display:flex;align-items:center;gap:12px;padding:10px 14px;margin-top:10px">
          <span style="flex:1">„{zuletzt.text}“ abgehakt</span>
          <button class="knopf zweit klein-knopf" onClick={rueckgaengig}>Rückgängig</button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------ Ausgaben im Monat ----
function Monat() {
  const { daten, aktion, melde } = useApp();
  const h = daten.haushalt;
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const [betrag, setBetrag] = useState('');
  const [wofuer, setWofuer] = useState('');
  const [art, setArt] = useState<AusgabeArt>('einkauf');
  const [tag, setTag] = useState(heute());
  const fix = h.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const imMonat = h.ausgaben.filter((a) => a.datum.startsWith(monat));
  const proArt = (a: AusgabeArt) => imMonat.filter((x) => x.art === a).reduce((s, x) => s + x.betragCent, 0);
  const variabel = imMonat.reduce((s, x) => s + x.betragCent, 0);
  const [formOffen, setFormOffen] = useState(neuGewuenscht());
  const betragFeld = useFokus<HTMLInputElement>(formOffen);

  return (
    <>
      <Kopf titel="Ausgaben" />
      <MonatsWahl monat={monat} setMonat={setMonat} summe={variabel} />
      {imMonat.length > 0 && <p class="summen-zeile">
        {GELD_KATEGORIEN.map((k) => ({ ...k, wert2: imMonat.filter((x) => katVon(x) === k.wert).reduce((s, x) => s + x.betragCent, 0) })).filter((k) => k.wert2 > 0).map((k) => `${k.text} ${euro(k.wert2)}`).join(' · ')}
      </p>}

      {formOffen && <form class="karte" onSubmit={async (e) => {
        e.preventDefault();
        let cent: number;
        try { cent = Math.abs(euroZuCent(betrag)); } catch (x) { return melde('fehler', (x as Error).message); }
        if (!cent) return melde('fehler', 'Bitte einen Betrag eingeben.');
        const ok = await aktion('Speichere …', async () => {
          await daten.haushaltAusgabeSpeichern({ id: neueId(), datum: tag, betragCent: cent, wofuer: wofuer.trim(), art });
          return true;
        });
        if (ok) { setBetrag(''); setWofuer(''); setFormOffen(false); if (!tag.startsWith(monat)) setMonat(tag.slice(0, 7)); }
      }}>
        <h2>Ausgabe eintragen</h2>
        <BelegFeld uebernehmen={(e) => {
          const felder: string[] = [];
          if (e.bruttoCent) { setBetrag(euro(e.bruttoCent, false)); felder.push('Betrag'); }
          if (e.beschreibung) { setWofuer(e.beschreibung); felder.push('Wofür'); }
          if (e.datum) { setTag(e.datum); felder.push('Datum'); }
          if (e.hausArt) { setArt(e.hausArt); felder.push('Art'); }
          return felder;
        }} />
        <div class="raster">
          <div class="feld s1"><label>Betrag (€)</label><input type="text" inputMode="decimal" ref={betragFeld} value={betrag} onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} placeholder="0,00" required /></div>
          <div class="feld s2"><label>Wofür / Wo</label><input type="text" value={wofuer} onInput={(e) => setWofuer((e.target as HTMLInputElement).value)} placeholder="z. B. REWE, Baumarkt" required /></div>
          <div class="feld s2"><label>Art</label>
            <div class="segment">{AUSGABE_ARTEN.map((a) => <a class={art === a.wert ? 'aktiv' : ''} onClick={() => setArt(a.wert)}>{a.text}</a>)}</div></div>
          <div class="feld s1"><label>Datum</label><input type="date" value={tag} onInput={(e) => setTag((e.target as HTMLInputElement).value || heute())} /></div>
        </div>
        <div class="leiste" style="margin:14px 0 0"><button class="knopf"><Icon n="plus" groesse={18} /> Eintragen</button><button type="button" class="knopf text" onClick={() => setFormOffen(false)}>Abbrechen</button></div>
      </form>}

      {imMonat.length > 0 && <div class="ios-liste">
        {imMonat.map((a) => (
          <Zeile titel={a.wofuer} rechts={euro(a.betragCent)}
            unter={[datumKurz(a.datum), GELD_KATEGORIEN.find((x) => x.wert === katVon(a))?.text, teilungText(a, daten.firmen)].filter(Boolean).join(' · ')}
            onLoeschen={() => aktion('', () => daten.haushaltAusgabeLoeschen(a.id))} loeschenFrage={`„${a.wofuer}“ löschen?`} />
        ))}
      </div>}
      {!imMonat.length && <p class="leer-text">Noch keine Ausgaben in diesem Monat.</p>}
    </>
  );
}

// ------------------------------------------------------------- Fixkosten ----
const LEER_FIX = (): Fixkosten => ({ id: neueId(), name: '', betragCent: 0, intervall: 'monatlich', gruppe: 'wohnen' });

function ZuhauseFix() {
  const { daten } = useApp();
  return <FixkostenListe liste={daten.haushalt.fixkosten} speichern={(f) => daten.fixkostenSpeichern(f)} loeschen={(id) => daten.fixkostenLoeschen(id)} unter="Was regelmäßig abgeht" />;
}

export interface FixQuelle { liste: Fixkosten[]; speichern: (f: Fixkosten) => Promise<void>; loeschen: (id: string) => Promise<void>; unter: string; extra?: preact.ComponentChildren }

export function FixkostenListe(q: FixQuelle) {
  const { liste } = q;
  const { aktion } = useApp();
  const [bearb, setBearb] = useState<Fixkosten | null>(neuGewuenscht() ? LEER_FIX() : null);
  const gesamt = liste.reduce((s, f) => s + proMonat(f), 0);
  return (
    <>
      <Kopf titel="Fixkosten" rechts={!bearb && liste.length > 0 && <button class="knopf" onClick={() => setBearb(LEER_FIX())}><Icon n="plus" groesse={18} /> Hinzufügen</button>} />
      {liste.length > 0 && <div class="summe-zeile">
        <span><b>{euro(gesamt)}</b> pro Monat</span><span class="grau">{euro(gesamt * 12)} im Jahr · {liste.length} Posten</span>
      </div>}
      {bearb && <FixFormular key={bearb.id} f={bearb} q={q} schliessen={() => setBearb(null)} />}
      {q.extra}
      {FIX_GRUPPEN.map((g) => {
        const teil = liste.filter((f) => f.gruppe === g.wert);
        if (!teil.length) return null;
        return (
          <>
            <h3 class="ios-gruppe">{g.text} · {euro(teil.reduce((s, f) => s + proMonat(f), 0))} im Monat</h3>
            <div class="ios-liste">
              {teil.map((f) => (
                <Zeile titel={f.name} rechts={euro(proMonat(f))} onTipp={() => { setBearb({ ...f }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  unter={[`${euro(f.betragCent)} ${INTERVALLE.find((i) => i.wert === f.intervall)?.text ?? ''}`.trim(), f.notiz].filter(Boolean).join(' · ')}
                  onLoeschen={() => aktion('', () => q.loeschen(f.id))} loeschenFrage={`„${f.name}“ löschen?`} />
              ))}
            </div>
          </>
        );
      })}
      {!liste.length && !bearb && (
        <div class="karte leer"><div class="gross">Noch keine Fixkosten</div>
          Tragt einmal alles ein, was regelmäßig abgeht – Miete oder Kredit, Strom, Versicherungen, Handy, Streaming …<br /><br />
          <button class="knopf" onClick={() => setBearb(LEER_FIX())}><Icon n="plus" groesse={18} /> Ersten Posten anlegen</button></div>
      )}
    </>
  );
}

function FixFormular({ f, q, schliessen }: { f: Fixkosten; q: FixQuelle; schliessen: () => void }) {
  const { aktion, melde } = useApp();
  const [x, setX] = useState(f);
  const [betrag, setBetrag] = useState(f.betragCent ? euro(f.betragCent, false) : '');
  const vorhanden = q.liste.some((y) => y.id === f.id);
  return (
    <form class="karte" onSubmit={async (e) => {
      e.preventDefault();
      let cent: number;
      try { cent = Math.abs(euroZuCent(betrag)); } catch (y) { return melde('fehler', (y as Error).message); }
      if (!cent || !x.name.trim()) return melde('fehler', 'Bitte Bezeichnung und Betrag angeben.');
      if (await aktion('Speichere …', async () => { await q.speichern({ ...x, name: x.name.trim(), betragCent: cent }); return true; })) schliessen();
    }}>
      <div class="leiste"><h2 style="margin:0">{vorhanden ? 'Fixkosten bearbeiten' : 'Neue Fixkosten'}</h2>
        <div class="rechts"><button type="button" class="weg" onClick={schliessen} aria-label="Schließen"><Icon n="kreuz" groesse={18} /></button></div></div>
      <div class="raster">
        <div class="feld s2"><label>Bezeichnung</label><input type="text" value={x.name} onInput={(e) => setX({ ...x, name: (e.target as HTMLInputElement).value })} placeholder="z. B. Strom, Kfz-Versicherung" required /></div>
        <div class="feld s1"><label>Betrag (€)</label><input type="text" inputMode="decimal" value={betrag} onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} placeholder="0,00" required /></div>
        <div class="feld s1"><label>Wie oft?</label>
          <select value={x.intervall} onChange={(e) => setX({ ...x, intervall: (e.target as HTMLSelectElement).value as Intervall })}>
            {INTERVALLE.map((i) => <option value={i.wert}>{i.text}</option>)}</select></div>
        <div class="feld s2"><label>Bereich</label>
          <select value={x.gruppe} onChange={(e) => setX({ ...x, gruppe: (e.target as HTMLSelectElement).value as FixGruppe })}>
            {FIX_GRUPPEN.map((g) => <option value={g.wert}>{g.text}</option>)}</select></div>
        <div class="feld s6"><label>Notiz (optional)</label><input type="text" value={x.notiz ?? ''} onInput={(e) => setX({ ...x, notiz: (e.target as HTMLInputElement).value || undefined })} placeholder="z. B. Vertragsnummer, wird am 1. abgebucht" /></div>
      </div>
      <div class="leiste" style="margin:14px 0 0">
        <button class="knopf">Speichern</button>
        {vorhanden && <button type="button" class="knopf gefahr" style="margin-left:auto" onClick={async () => {
          if (confirm(`„${f.name}“ löschen?`) && await aktion('Lösche …', async () => { await q.loeschen(f.id); return true; })) schliessen();
        }}><Icon n="papierkorb" groesse={16} /> Löschen</button>}
      </div>
    </form>
  );
}
