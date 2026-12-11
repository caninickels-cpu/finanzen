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
import { datum } from '../ui';
import { BelegFeld } from './belegfeld';
import { BeitragKarte } from './privat';

const neuGewuenscht = () => new URLSearchParams(location.hash.split('?')[1] ?? '').has('neu');
/** Feld beim Öffnen fokussieren (z. B. nach Tipp auf „+“) */
function useFokus<T extends HTMLElement>(an: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => { if (an) setTimeout(() => ref.current?.focus(), 60); }, [an]);
  return ref;
}

export function Haushalt({ reiter }: { reiter?: string }) {
  if (reiter === 'einkauf') return <><Kopf titel="Einkaufsliste" unter="Was ihr beide noch besorgen wollt" /><Einkaufsliste /></>;
  if (reiter === 'monat') return <Monat />;
  if (reiter === 'fix') return <ZuhauseFix />;
  return <ZuhauseUebersicht />;
}

function Kopf({ titel, unter, rechts }: { titel: string; unter?: string; rechts?: preact.ComponentChildren }) {
  return <div class="kopfzeile"><div><h1>{titel}</h1>{unter && <p class="unter">{unter}</p>}</div>{rechts && <div class="rechts">{rechts}</div>}</div>;
}

// ------------------------------------------------------------- Übersicht ----
function ZuhauseUebersicht() {
  const { daten } = useApp();
  const h = daten.haushalt;
  const monat = heute().slice(0, 7);
  const fix = h.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const imMonat = h.ausgaben.filter((a) => a.datum.startsWith(monat));
  const proArt = (a: AusgabeArt) => imMonat.filter((x) => x.art === a).reduce((s, x) => s + x.betragCent, 0);
  const variabel = imMonat.reduce((s, x) => s + x.betragCent, 0);
  const offen = h.einkauf.filter((e) => !e.erledigt);
  const teile = [
    { text: 'Fixkosten', wert: fix, klasse: 'fix' },
    ...AUSGABE_ARTEN.map((a) => ({ text: a.text, wert: proArt(a.wert), klasse: a.wert })),
  ];
  const gesamt = fix + variabel;
  const stunde = new Date().getHours();
  const gruss = stunde < 11 ? 'Guten Morgen' : stunde < 18 ? 'Hallo ihr zwei' : 'Guten Abend';
  const letzte = [...h.ausgaben].sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 5);
  // Gemeinsames Konto: Einzahlungen beider minus Fixkosten und Ausgaben
  const einzahlung = h.beitraege.reduce((s, b) => s + b.betragCent, 0);
  const uebrig = einzahlung - gesamt;
  const [beitraegeAuf, setBeitraegeAuf] = useState(false);
  return (
    <>
      <Kopf titel={gruss} unter={`Zuhause · ${monatsName(monat)}`} />
      <div class={`karte uebrig ${uebrig < 0 ? 'minus' : ''}`}>
        <span class="lbl">Gemeinsames Konto · übrig im {monatsName(monat).split(' ')[0]}</span>
        <b>{einzahlung ? euro(uebrig) : '–'}</b>
        <div class="zeilen">
          {h.beitraege.map((b) => <div class="zeile"><span>Einzahlung {b.name.split(' ')[0]}</span><b class="plus">+ {euro(b.betragCent)}</b></div>)}
          <a href="#/haushalt/fix"><span>Fixkosten</span><b>− {euro(fix)}</b></a>
          <a href="#/haushalt/monat"><span>Ausgaben</span><b>− {euro(variabel)}</b></a>
        </div>
        {!einzahlung && <p class="grau" style="margin:10px 0 0">Tragt ein, wie viel jeder monatlich aufs gemeinsame Konto zahlt – dann seht ihr hier, was übrig bleibt.</p>}
        <a class="hilfe" style="margin-top:10px" onClick={() => setBeitraegeAuf(!beitraegeAuf)}>{beitraegeAuf ? 'Fertig' : einzahlung ? 'Einzahlungen ändern' : 'Einzahlungen eintragen'}</a>
      </div>
      {beitraegeAuf && daten.firmen.map((f) => <BeitragKarte key={f.id} id={f.id} name={f.name} />)}

      <div class="kacheln drei">
        <a class="kachel klickbar" href="#/haushalt/monat"><div class="lbl">Ausgegeben im {monatsName(monat).split(' ')[0]}</div><div class="wert">{euro(gesamt)}</div><div class="neben">inkl. {euro(fix)} Fixkosten</div></a>
        <a class="kachel klickbar" href="#/haushalt/einkauf"><div class="lbl">Einkaufsliste</div><div class="wert">{offen.length}</div><div class="neben">{offen.length === 1 ? 'Artikel' : 'Artikel'} offen</div></a>
        <a class="kachel klickbar" href="#/haushalt/fix"><div class="lbl">Fixkosten</div><div class="wert">{euro(fix)}</div><div class="neben">pro Monat · {h.fixkosten.length} Posten</div></a>
      </div>

      <div class="karte">
        <h2>Wohin das Geld diesen Monat geht</h2>
        {gesamt > 0 ? (
          <>
            <div class="anteil-balken">
              {teile.filter((t) => t.wert > 0).map((t) => <span class={`teil ${t.klasse}`} style={{ flex: t.wert }} title={`${t.text}: ${euro(t.wert)}`} />)}
            </div>
            <div class="anteil-legende">
              {teile.map((t) => <div><span class={`punkt ${t.klasse}`} /><span class="grau">{t.text}</span><b>{euro(t.wert)}</b></div>)}
            </div>
          </>
        ) : <p class="grau" style="margin:0">Noch nichts eingetragen. Tippt unten auf <b>+</b>, um die erste Ausgabe einzutragen.</p>}
      </div>

      <div class="zwei">
        <div class="karte">
          <div class="leiste" style="margin:0 0 8px"><h2 style="margin:0">Einkaufsliste</h2><a class="rechts hilfe" href="#/haushalt/einkauf">Alle ansehen →</a></div>
          {offen.length ? offen.slice(0, 6).map((e) => <div class="mini-zeile"><span class="punkt-leer" />{e.text}</div>)
            : <p class="grau" style="margin:0">Alles da.</p>}
          {offen.length > 6 && <div class="hilfe" style="margin-top:6px">+ {offen.length - 6} weitere</div>}
        </div>
        <div class="karte">
          <div class="leiste" style="margin:0 0 8px"><h2 style="margin:0">Letzte Ausgaben</h2><a class="rechts hilfe" href="#/haushalt/monat">Alle ansehen →</a></div>
          {letzte.length ? letzte.map((a) => <div class="mini-zeile"><span style="flex:1">{a.wofuer}<span class="grau klein"> · {datum(a.datum)}</span></span><b>{euro(a.betragCent)}</b></div>)
            : <p class="grau" style="margin:0">Noch keine Ausgaben.</p>}
        </div>
      </div>
    </>
  );
}

function Einkaufsliste() {
  const { daten, aktion, melde, version, neu: aktualisieren } = useApp();
  // Sofort anzeigen, im Hintergrund speichern
  const [wartend, setWartend] = useState<EinkaufEintrag[]>([]);
  const liste = useMemo(() => [...wartend.filter((w) => !daten.haushalt.einkauf.some((e) => e.id === w.id)), ...daten.haushalt.einkauf], [wartend, daten.haushalt.einkauf, version]);
  const [text, setText] = useState('');
  const feld = useFokus<HTMLInputElement>(neuGewuenscht());
  const [einfuegen, setEinfuegen] = useState(false);
  const [block, setBlock] = useState('');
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
        <input type="text" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder="Was fehlt? z. B. Hafermilch" style="flex:1" aria-label="Neuer Artikel" ref={feld} />
        <button class="knopf" disabled={!text.trim()} aria-label="Hinzufügen"><Icon n="plus" groesse={18} /></button>
      </form>
      <div class="karte" style="padding:6px 0">
        {offen.length === 0 && <div class="leer" style="padding:28px">Alles da.</div>}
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
      <p class="hilfe" style="margin-top:20px">
        <a onClick={() => setEinfuegen(!einfuegen)}>Liste aus Google Notizen übernehmen</a> – in Google Notizen die Liste öffnen, alles markieren, kopieren und hier einfügen.
      </p>
      {einfuegen && (
        <div class="karte">
          <textarea value={block} onInput={(e) => setBlock((e.target as HTMLTextAreaElement).value)} placeholder={'Milch\nBrot\nÄpfel'} style="min-height:150px" />
          <div class="leiste" style="margin:12px 0 0"><button class="knopf" onClick={async () => { await hinzufuegen(block.split(/\r?\n/)); setBlock(''); setEinfuegen(false); }}>Alle übernehmen</button></div>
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
      <Kopf titel="Ausgaben" unter="Was ihr im Monat ausgebt" rechts={!formOffen && <button class="knopf" onClick={() => setFormOffen(true)}><Icon n="plus" groesse={18} /> Ausgabe eintragen</button>} />
      <div class="leiste">
        <div class="segment" style="align-items:center">
          <a onClick={() => setMonat(monatVerschieben(monat, -1))} aria-label="Vormonat"><Icon n="zurueck" groesse={16} /></a>
          <span style="padding:5px 12px;font-weight:600;font-size:14px;min-width:150px;text-align:center">{monatsName(monat)}</span>
          <a onClick={() => setMonat(monatVerschieben(monat, 1))} aria-label="Nächster Monat"><Icon n="pfeil" groesse={16} /></a>
        </div>
      </div>
      <div class="kacheln">
        <div class="kachel klickbar" onClick={() => (location.hash = '/haushalt/fix')}><div class="lbl">Fixkosten</div><div class="wert">{euro(fix)}</div><div class="neben">{h.fixkosten.length} Posten, pro Monat</div></div>
        <div class="kachel"><div class="lbl">Einkäufe</div><div class="wert">{euro(proArt('einkauf'))}</div><div class="neben">{imMonat.filter((x) => x.art === 'einkauf').length} Einträge</div></div>
        <div class="kachel"><div class="lbl">Haus & Sonstiges</div><div class="wert">{euro(proArt('haus') + proArt('sonstiges'))}</div><div class="neben">davon Haus {euro(proArt('haus'))}</div></div>
        <div class="kachel betont"><div class="lbl">Gesamt im Monat</div><div class="wert">{euro(fix + variabel)}</div><div class="neben">Fixkosten + Ausgaben</div></div>
      </div>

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

      <h2>Ausgaben im {monatsName(monat)}</h2>
      <table class="liste handykarten">
        <tr><th style="width:110px">Datum</th><th>Wofür</th><th style="width:160px">Art</th><th class="r" style="width:130px">Betrag</th><th style="width:44px" /></tr>
        {imMonat.map((a) => (
          <tr>
            <td class="hk-datum">{datum(a.datum)}</td>
            <td class="fett hk-titel">{a.wofuer}</td>
            <td class="hk-status"><span class={`badge art-${a.art}`}>{AUSGABE_ARTEN.find((x) => x.wert === a.art)?.text}</span></td>
            <td class="r zahlen hk-betrag">{euro(a.betragCent)}</td>
            <td class="hk-aktion"><button class="weg" title="Löschen" onClick={() => confirm(`„${a.wofuer}“ löschen?`) && aktion('Lösche …', () => daten.haushaltAusgabeLoeschen(a.id))}><Icon n="papierkorb" groesse={16} /></button></td>
          </tr>
        ))}
        {!imMonat.length && <tr><td colSpan={5} class="leer">Noch keine Ausgaben in diesem Monat.</td></tr>}
      </table>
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
  const [bearb, setBearb] = useState<Fixkosten | null>(neuGewuenscht() ? LEER_FIX() : null);
  const gesamt = liste.reduce((s, f) => s + proMonat(f), 0);
  return (
    <>
      <Kopf titel="Fixkosten" unter={q.unter} rechts={!bearb && liste.length > 0 && <button class="knopf" onClick={() => setBearb(LEER_FIX())}><Icon n="plus" groesse={18} /> Hinzufügen</button>} />
      {liste.length > 0 && <div class="kacheln drei">
        <div class="kachel betont"><div class="lbl">Fixkosten pro Monat</div><div class="wert">{euro(gesamt)}</div><div class="neben">jährliche Posten anteilig</div></div>
        <div class="kachel"><div class="lbl">Pro Jahr</div><div class="wert">{euro(gesamt * 12)}</div></div>
        <div class="kachel"><div class="lbl">Posten</div><div class="wert">{liste.length}</div></div>
      </div>}
      {bearb && <FixFormular key={bearb.id} f={bearb} q={q} schliessen={() => setBearb(null)} />}
      {q.extra}
      {FIX_GRUPPEN.map((g) => {
        const teil = liste.filter((f) => f.gruppe === g.wert);
        if (!teil.length) return null;
        return (
          <>
            <h2>{g.text} <span class="grau klein" style="font-weight:500">· {euro(teil.reduce((s, f) => s + proMonat(f), 0))} pro Monat</span></h2>
            <table class="liste handykarten ohne-kopf">
              {teil.map((f) => (
                <tr class="klick" onClick={() => setBearb({ ...f })}>
                  <td class="fett hk-titel">{f.name}{f.notiz && <div class="klein grau" style="font-weight:400">{f.notiz}</div>}</td>
                  <td class="grau hk-neben" style="width:220px">{euro(f.betragCent)} {INTERVALLE.find((i) => i.wert === f.intervall)?.text}</td>
                  <td class="r zahlen fett hk-betrag" style="width:140px">{euro(proMonat(f))}<div class="klein grau" style="font-weight:400">pro Monat</div></td>
                  <td class="pfeil hk-weg"><Icon n="stift" groesse={16} /></td>
                </tr>
              ))}
            </table>
          </>
        );
      })}
      {!liste.length && !bearb && (
        <div class="karte leer"><div class="gross">Noch keine Fixkosten</div>
          Tragt einmal alles ein, was regelmäßig abgeht – Miete oder Kredit, Strom, Versicherungen, Handy, Streaming …<br /><br />
          <button class="knopf" onClick={() => setBearb(LEER_FIX())}><Icon n="plus" groesse={18} /> Ersten Posten anlegen</button></div>
      )}
      {liste.length > 0 && <p class="hilfe" style="margin-top:12px">Zum Ändern oder Löschen einfach auf einen Posten klicken.</p>}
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
