import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { monatsName, monatVerschieben, proMonat, type Fixkosten } from '../kern/haushalt';
import { AUSGABE_KATEGORIEN, EINNAHME_KATEGORIEN, katText, privatKategorie, type PrivatArt, type PrivatBuchung } from '../kern/privat';
import { heute, neueId } from '../speicher/daten';
import { Icon } from '../icons';
import { Zeile, datumKurz } from '../ui';
import { BelegFeld } from './belegfeld';
import { FixkostenListe, MonatsWahl } from './haushalt';
import { AugeKnopf, G, minus } from './zuhause';

const neuGewuenscht = () => new URLSearchParams(location.hash.split('?')[1] ?? '').has('neu');

export function Privat({ teil }: { teil?: string }) {
  if (teil === 'einnahmen') return <Buchungen art="einnahme" />;
  if (teil === 'ausgaben') return <Buchungen art="ausgabe" />;
  if (teil === 'fix') return <PrivatFix />;
  return <PrivatUebersicht />;
}

// ---------------------------------------------------------------- Übersicht
function PrivatUebersicht() {
  const { daten } = useApp();
  const b = daten.privat;
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const ein = b.einnahmen.filter((x) => x.datum.startsWith(monat));
  const aus = b.ausgaben.filter((x) => x.datum.startsWith(monat));
  const summe = (l: PrivatBuchung[]) => l.reduce((s, x) => s + x.betragCent, 0);
  const fix = b.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const anteil = daten.haushalt.beitraege.find((x) => x.id === daten.personId)?.betragCent ?? 0;
  const einnahmen = summe(ein);
  const ausgaben = summe(aus) + fix + anteil;
  const uebrig = einnahmen - ausgaben;
  const proKat = AUSGABE_KATEGORIEN.map((k) => ({ ...k, wert: summe(aus.filter((x) => x.kategorie === k.wert)) })).filter((k) => k.wert > 0);
  const teile = [
    ...(fix ? [{ text: 'Fixkosten', wert: fix, klasse: 'fix' }] : []),
    ...(anteil ? [{ text: 'Beitrag Zuhause', wert: anteil, klasse: 'haus' }] : []),
    ...proKat.map((k, i) => ({ text: k.text, wert: k.wert, klasse: ['einkauf', 'sonstiges', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'][i] })),
  ];
  return (
    <>
      <div class="kopfzeile"><AugeKnopf /><div><h1>Privat</h1><p class="unter"><Icon n="schloss" groesse={13} /> Nur für dich sichtbar</p></div></div>
      <MonatsWahl monat={monat} setMonat={setMonat} />
      <div class={`karte uebrig ${uebrig < 0 ? 'minus' : ''}`}>
        <span class="lbl">Übrig im {monatsName(monat).split(' ')[0]}</span>
        <b><G>{euro(uebrig)}</G></b>
        <div class="zeilen">
          <a href="#/privat/einnahmen"><span>Einnahmen</span><b class="plus"><G>+ {euro(einnahmen)}</G></b></a>
          <a href="#/privat/ausgaben"><span>Ausgaben</span><b><G>{minus(summe(aus))}</G></b></a>
          <a href="#/privat/fix"><span>Fixkosten</span><b><G>{minus(fix)}</G></b></a>
          {anteil > 0 && <a href="#/gemeinsam/konto"><span>Beitrag gemeinsames Konto</span><b><G>{minus(anteil)}</G></b></a>}
        </div>
      </div>
      {ausgaben > 0 && <div class="karte">
        <h2>Wohin das Geld geht</h2>
        {<>
          <div class="anteil-balken">{teile.map((t) => <span class={`teil ${t.klasse}`} style={{ flex: t.wert }} title={`${t.text}: ${euro(t.wert)}`} />)}</div>
          <div class="anteil-legende">{teile.map((t) => <div><span class={`punkt ${t.klasse}`} /><span class="grau">{t.text}</span><b><G>{euro(t.wert)}</G></b></div>)}</div>
        </>}
      </div>}
    </>
  );
}

// ------------------------------------------------------ Einnahmen/Ausgaben
function Buchungen({ art }: { art: PrivatArt }) {
  const { daten, aktion, rueckgaengig } = useApp();
  const alle = art === 'einnahme' ? daten.privat.einnahmen : daten.privat.ausgaben;
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const [bearb, setBearb] = useState<PrivatBuchung | null>(neuGewuenscht() ? leer(art) : null);
  const liste = alle.filter((x) => x.datum.startsWith(monat));
  const titel = art === 'einnahme' ? 'Einnahmen' : 'Ausgaben';
  return (
    <>
      <div class="kopfzeile">
        <div><a class="zurueck-link" href="#/privat"><Icon n="zurueck" groesse={16} /> Privat</a><h1>{titel}</h1></div>
      </div>
      {bearb && <BuchungForm key={bearb.id} art={art} x={bearb} schliessen={(d) => { setBearb(null); if (d) setMonat(d.slice(0, 7)); }} />}
      <MonatsWahl monat={monat} setMonat={setMonat} summe={liste.reduce((s, x) => s + x.betragCent, 0)} />
      {liste.length > 0 && <div class="ios-liste">
        {liste.map((x) => (
          <Zeile titel={x.text} unter={x.text === katText(art, x.kategorie) ? datumKurz(x.datum) : `${datumKurz(x.datum)} · ${katText(art, x.kategorie)}`}
            rechts={`${art === 'einnahme' ? '+ ' : ''}${euro(x.betragCent)}`} rechtsKlasse={art === 'einnahme' ? 'plus' : ''}
            onTipp={() => { setBearb({ ...x }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            onLoeschen={async () => { await aktion('', async () => { await daten.privatBuchungLoeschen(art, x.id); return true; }); rueckgaengig(`„${x.text}“ gelöscht`, () => aktion('', () => daten.privatBuchungSpeichern(art, x))); }} />
        ))}
      </div>}
      {!liste.length && <p class="leer-text">Noch keine {titel} im {monatsName(monat)}.</p>}
    </>
  );
}

const leer = (art: PrivatArt): PrivatBuchung => {
  return { id: neueId(), datum: heute(), betragCent: 0, text: '', kategorie: art === 'einnahme' ? 'gehalt' : 'lebensmittel' };
};

function BuchungForm({ art, x: start, schliessen }: { art: PrivatArt; x: PrivatBuchung; schliessen: (datum?: string) => void }) {
  const { daten, aktion, melde } = useApp();
  const [x, setX] = useState(start);
  const [betrag, setBetrag] = useState(start.betragCent ? euro(start.betragCent, false) : '');
  const vorhanden = (art === 'einnahme' ? daten.privat.einnahmen : daten.privat.ausgaben).some((y) => y.id === start.id);
  const kats = art === 'einnahme' ? EINNAHME_KATEGORIEN : AUSGABE_KATEGORIEN;
  return (
    <form class="karte" onSubmit={async (e) => {
      e.preventDefault();
      let cent: number;
      try { cent = Math.abs(euroZuCent(betrag)); } catch (y) { return melde('fehler', (y as Error).message); }
      if (!cent || !x.text.trim()) return melde('fehler', 'Bitte Betrag und „Wofür“ angeben.');
      const neu = { ...x, text: x.text.trim(), betragCent: cent };
      if (await aktion('Speichere …', async () => { await daten.privatBuchungSpeichern(art, neu); return true; })) { melde('ok', `${art === 'einnahme' ? 'Einnahme' : 'Ausgabe'} gespeichert.`); schliessen(neu.datum); }
    }}>
      <div class="leiste" style="margin:0 0 10px"><h2 style="margin:0">{vorhanden ? 'Bearbeiten' : art === 'einnahme' ? 'Einnahme eintragen' : 'Ausgabe eintragen'}</h2>
        <button type="button" class="weg rechts" onClick={() => schliessen()} aria-label="Schließen"><Icon n="kreuz" groesse={18} /></button></div>
      {art === 'ausgabe' && !vorhanden && <BelegFeld uebernehmen={(e) => {
        const f: string[] = [];
        if (e.bruttoCent) { setBetrag(euro(e.bruttoCent, false)); f.push('Betrag'); }
        const k = privatKategorie(`${e.beschreibung ?? ''}`);
        setX((y) => ({ ...y, text: e.beschreibung ?? y.text, datum: e.datum ?? y.datum, kategorie: k ?? y.kategorie }));
        if (e.beschreibung) f.push('Wofür'); if (e.datum) f.push('Datum'); if (k) f.push('Kategorie');
        return f;
      }} />}
      <div class="raster">
        <div class="feld s1"><label>Betrag (€)</label><input type="text" inputMode="decimal" value={betrag} onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} placeholder="0,00" required /></div>
        <div class="feld s3"><label>{art === 'einnahme' ? 'Woher' : 'Wofür / Wo'}</label><input type="text" value={x.text} onInput={(e) => setX({ ...x, text: (e.target as HTMLInputElement).value })} placeholder={art === 'einnahme' ? 'z. B. Gehalt Dezember' : 'z. B. Friseur, Geburtstagsgeschenk'} required /></div>
        <div class="feld s2"><label>Datum</label><input type="date" value={x.datum} onInput={(e) => setX({ ...x, datum: (e.target as HTMLInputElement).value })} /></div>
        <div class="feld s6"><label>Kategorie</label>
          <div class="segment chips">{kats.map((k) => <a class={x.kategorie === k.wert ? 'aktiv' : ''} onClick={() => setX({ ...x, kategorie: k.wert })}>{k.text}</a>)}</div></div>
      </div>
      <div class="leiste" style="margin:14px 0 0"><button class="knopf">Speichern</button><button type="button" class="knopf text" onClick={() => schliessen()}>Abbrechen</button></div>
    </form>
  );
}

// ---------------------------------------------------------------- Fixkosten
function PrivatFix() {
  const { daten } = useApp();
  return (
    <><a class="zurueck-link" href="#/privat"><Icon n="zurueck" groesse={16} /> Privat</a><FixkostenListe liste={daten.privat.fixkosten} speichern={(f: Fixkosten) => daten.privatFixSpeichern(f)} loeschen={(id) => daten.privatFixLoeschen(id)}
      unter="" /></>
  );
}

/** „Fürs Zuhause“: schlichte Zeile mit Betrag – Tippen öffnet ein kleines Fenster zum Ändern */
export function BeitragZeile({ id, name, titel, karte = true }: { id?: string; name?: string; titel?: string; karte?: boolean }) {
  const { daten } = useApp();
  const fid = id ?? daten.personId;
  const fname = name ?? daten.personName;
  const jetzt = daten.haushalt.beitraege.find((x) => x.id === fid)?.betragCent ?? 0;
  const [offen, setOffen] = useState(false);
  return (
    <>
      <button type="button" class={`beitrag-zeile ${karte ? 'als-karte' : ''} ${jetzt ? '' : 'leer'}`} onClick={() => setOffen(true)}>
        {karte && <span class="symbol"><Icon n="haus" groesse={18} /></span>}
        <span class="mitte"><b>{titel ?? 'Fürs Zuhause'}</b>{karte && <span class="grau">aufs gemeinsame Konto</span>}</span>
        <span class="betrag">{jetzt ? <>{euro(jetzt)}<span class="grau">pro Monat</span></> : karte ? 'Festlegen' : 'Keine'}</span>
        <Icon n="pfeil" groesse={16} />
      </button>
      {offen && <BeitragFenster id={fid} name={fname} jetzt={jetzt} schliessen={() => setOffen(false)} />}
    </>
  );
}

function BeitragFenster({ id, name, jetzt, schliessen }: { id: string; name: string; jetzt: number; schliessen: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [wert, setWert] = useState(jetzt ? euro(jetzt, false) : '1.200,00');
  const speichern = async (c: number) => {
    if (await aktion('Speichere …', async () => { await daten.beitragSetzen(id, name, c); return true; })) {
      melde('ok', c ? `${name.split(' ')[0]}: ${euro(c)} pro Monat fürs Zuhause.` : 'Beitrag entfernt.'); schliessen();
    }
  };
  return (
    <>
      <div class="schleier an" style="z-index:60" onClick={schliessen} />
      <form class="fenster" onSubmit={(e) => {
        e.preventDefault();
        try { speichern(Math.abs(euroZuCent(wert || '0'))); } catch (x) { melde('fehler', (x as Error).message); }
      }}>
        <span class="griff" />
        <h2>Fürs Zuhause – {name.split(' ')[0]}</h2>
        <p class="grau">Wie viel geht jeden Monat aufs gemeinsame Konto? Zählt privat als Fixkosten und im Zuhause als Einzahlung.</p>
        <div class="gross-eingabe"><input type="text" inputMode="decimal" value={wert} autoFocus onInput={(e) => setWert((e.target as HTMLInputElement).value)} /><span>€ / Monat</span></div>
        <button class="knopf gross" style="width:100%;justify-content:center">Speichern</button>
        <div class="leiste" style="justify-content:center;margin:10px 0 0">
          <button type="button" class="knopf text" onClick={schliessen}>Abbrechen</button>
          {jetzt > 0 && <button type="button" class="knopf text" style="color:var(--rot)" onClick={() => speichern(0)}>Kein Beitrag</button>}
        </div>
      </form>
    </>
  );
}
