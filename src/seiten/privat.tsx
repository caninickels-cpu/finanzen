import { useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { auswertung } from '../kern/euer';
import { monatsName, monatVerschieben, proMonat, type Fixkosten } from '../kern/haushalt';
import { AUSGABE_KATEGORIEN, EINNAHME_KATEGORIEN, katText, privatKategorie, type PrivatArt, type PrivatBuchung } from '../kern/privat';
import { heute, neueId } from '../speicher/daten';
import { Icon } from '../icons';
import { datum } from '../ui';
import { BelegFeld } from './belegfeld';
import { FixkostenListe } from './haushalt';

const neuGewuenscht = () => new URLSearchParams(location.hash.split('?')[1] ?? '').has('neu');

export function Privat({ teil }: { teil?: string }) {
  if (teil === 'einnahmen') return <Buchungen art="einnahme" />;
  if (teil === 'ausgaben') return <Buchungen art="ausgabe" />;
  if (teil === 'fix') return <PrivatFix />;
  return <PrivatUebersicht />;
}

/** Anteil am gemeinsamen Zuhause pro Monat (je nach Einstellung) */
function zuhauseAnteil(art: string | undefined, fest: number | undefined, zuhauseFix: number): number {
  if (art === 'haelfte') return Math.round(zuhauseFix / 2);
  if (art === 'fest') return fest ?? 0;
  return 0;
}

// ---------------------------------------------------------------- Übersicht
function PrivatUebersicht() {
  const { daten } = useApp();
  const fd = daten.aktiv!;
  const b = fd.privat;
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const jahr = monat.slice(0, 4);
  const ein = b.einnahmen.filter((x) => x.datum.startsWith(monat));
  const aus = b.ausgaben.filter((x) => x.datum.startsWith(monat));
  const summe = (l: PrivatBuchung[]) => l.reduce((s, x) => s + x.betragCent, 0);
  const fix = b.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const zuhauseFix = daten.haushalt.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const anteil = zuhauseAnteil(b.zuhause?.art, b.zuhause?.betragCent, zuhauseFix);
  const einnahmen = summe(ein);
  const ausgaben = summe(aus) + fix + anteil;
  const uebrig = einnahmen - ausgaben;
  const gewinn = useMemo(() => auswertung(jahr, fd.index.rechnungen, fd.betrieb, fd.firma.kleinunternehmer).ergebnis, [jahr, fd]);
  const entnommen = b.einnahmen.filter((x) => x.kategorie === 'entnahme' && x.datum.startsWith(jahr)).reduce((s, x) => s + x.betragCent, 0);
  const proKat = AUSGABE_KATEGORIEN.map((k) => ({ ...k, wert: summe(aus.filter((x) => x.kategorie === k.wert)) })).filter((k) => k.wert > 0);
  const teile = [
    ...(fix ? [{ text: 'Fixkosten', wert: fix, klasse: 'fix' }] : []),
    ...(anteil ? [{ text: 'Anteil Zuhause', wert: anteil, klasse: 'haus' }] : []),
    ...proKat.map((k, i) => ({ text: k.text, wert: k.wert, klasse: ['einkauf', 'sonstiges', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'][i] })),
  ];
  const vorname = fd.firma.inhaber?.split(' ')[0] || fd.firma.name.split(' ')[0];
  return (
    <>
      <div class="kopfzeile"><div><h1>Privat</h1><p class="unter">{vorname}s privates Finanzbuch – getrennt von der Firma</p></div></div>
      <div class="monatswahl">
        <button class="knopf text" onClick={() => setMonat(monatVerschieben(monat, -1))} aria-label="Vormonat"><Icon n="pfeil" groesse={18} stil="transform:rotate(180deg)" /></button>
        <b>{monatsName(monat)}</b>
        <button class="knopf text" onClick={() => setMonat(monatVerschieben(monat, 1))} aria-label="Nächster Monat"><Icon n="pfeil" groesse={18} /></button>
      </div>
      <div class={`karte uebrig ${uebrig < 0 ? 'minus' : ''}`}>
        <span class="lbl">Übrig im {monatsName(monat).split(' ')[0]}</span>
        <b>{euro(uebrig)}</b>
        <div class="zeilen">
          <a href="#/privat/einnahmen"><span>Einnahmen</span><b class="plus">+ {euro(einnahmen)}</b></a>
          <a href="#/privat/ausgaben"><span>Ausgaben</span><b>− {euro(summe(aus))}</b></a>
          <a href="#/privat/fix"><span>Fixkosten{anteil ? ' + Anteil Zuhause' : ''}</span><b>− {euro(fix + anteil)}</b></a>
        </div>
      </div>
      <div class="karte">
        <h2>Wohin das Geld geht</h2>
        {ausgaben > 0 ? <>
          <div class="anteil-balken">{teile.map((t) => <span class={`teil ${t.klasse}`} style={{ flex: t.wert }} title={`${t.text}: ${euro(t.wert)}`} />)}</div>
          <div class="anteil-legende">{teile.map((t) => <div><span class={`punkt ${t.klasse}`} /><span class="grau">{t.text}</span><b>{euro(t.wert)}</b></div>)}</div>
        </> : <p class="grau" style="margin:0">Noch keine Ausgaben in diesem Monat.</p>}
      </div>
      <div class="karte firma-info">
        <span class="symbol"><Icon n="firma" groesse={20} /></span>
        <div style="flex:1">
          <b>Firma {jahr}: Gewinn bisher {euro(gewinn)}</b>
          <span class="grau">davon privat entnommen: {euro(entnommen)} · nur zur Orientierung, wird hier nicht mitgezählt</span>
        </div>
        <a class="knopf zweit klein-knopf" href="#/privat/einnahmen?neu=1&entnahme=1">Entnahme eintragen</a>
      </div>
    </>
  );
}

// ------------------------------------------------------ Einnahmen/Ausgaben
function Buchungen({ art }: { art: PrivatArt }) {
  const { daten, aktion } = useApp();
  const fd = daten.aktiv!;
  const alle = art === 'einnahme' ? fd.privat.einnahmen : fd.privat.ausgaben;
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const [bearb, setBearb] = useState<PrivatBuchung | null>(neuGewuenscht() ? leer(art) : null);
  const liste = alle.filter((x) => x.datum.startsWith(monat));
  const titel = art === 'einnahme' ? 'Einnahmen' : 'Ausgaben';
  return (
    <>
      <div class="kopfzeile">
        <div><h1>{titel}</h1><p class="unter">{art === 'einnahme' ? 'Gehalt, Entnahmen aus der Firma, Kindergeld …' : 'Was du privat ausgibst'}</p></div>
        {!bearb && <div class="rechts"><button class="knopf" onClick={() => setBearb(leer(art))}><Icon n="plus" groesse={18} /> {art === 'einnahme' ? 'Einnahme' : 'Ausgabe'}</button></div>}
      </div>
      {bearb && <BuchungForm key={bearb.id} art={art} x={bearb} schliessen={(d) => { setBearb(null); if (d) setMonat(d.slice(0, 7)); }} />}
      <div class="monatswahl">
        <button class="knopf text" onClick={() => setMonat(monatVerschieben(monat, -1))} aria-label="Vormonat"><Icon n="pfeil" groesse={18} stil="transform:rotate(180deg)" /></button>
        <b>{monatsName(monat)} · {euro(liste.reduce((s, x) => s + x.betragCent, 0))}</b>
        <button class="knopf text" onClick={() => setMonat(monatVerschieben(monat, 1))} aria-label="Nächster Monat"><Icon n="pfeil" groesse={18} /></button>
      </div>
      <table class="liste handykarten">
        <tr><th style="width:110px">Datum</th><th>Wofür</th><th>Kategorie</th><th class="r">Betrag</th><th /></tr>
        {liste.map((x) => (
          <tr class="klick" onClick={() => { setBearb({ ...x }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
            <td class="hk-datum">{datum(x.datum)}</td>
            <td class="fett hk-titel">{x.text}{x.betriebId && <span class="badge" style="margin-left:6px">Rest von Firmenbeleg</span>}</td>
            <td class="hk-status"><span class="badge">{katText(art, x.kategorie)}</span></td>
            <td class={`r zahlen hk-betrag ${art === 'einnahme' ? 'plus' : ''}`}>{art === 'einnahme' ? '+ ' : ''}{euro(x.betragCent)}</td>
            <td class="hk-aktion"><button class="weg" title="Löschen" onClick={(e) => { e.stopPropagation(); if (confirm(`„${x.text}“ löschen?`)) aktion('Lösche …', async () => { await daten.privatBuchungLoeschen(art, x.id); return true; }); }}><Icon n="papierkorb" groesse={16} /></button></td>
          </tr>
        ))}
        {!liste.length && <tr><td colSpan={5} class="leer">Noch keine {titel} im {monatsName(monat)}.</td></tr>}
      </table>
    </>
  );
}

const leer = (art: PrivatArt): PrivatBuchung => {
  const entnahme = new URLSearchParams(location.hash.split('?')[1] ?? '').has('entnahme');
  return { id: neueId(), datum: heute(), betragCent: 0, text: entnahme ? 'Entnahme aus der Firma' : '', kategorie: art === 'einnahme' ? (entnahme ? 'entnahme' : 'gehalt') : 'lebensmittel' };
};

function BuchungForm({ art, x: start, schliessen }: { art: PrivatArt; x: PrivatBuchung; schliessen: (datum?: string) => void }) {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const [x, setX] = useState(start);
  const [betrag, setBetrag] = useState(start.betragCent ? euro(start.betragCent, false) : '');
  const vorhanden = (art === 'einnahme' ? fd.privat.einnahmen : fd.privat.ausgaben).some((y) => y.id === start.id);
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
      {x.kategorie === 'entnahme' && <p class="hilfe" style="margin:10px 0 0">Eine Entnahme ist Geld, das du dir vom Geschäftskonto aufs Privatkonto überweist. Sie ändert den Gewinn der Firma nicht und taucht in der EÜR nicht auf.</p>}
      <div class="leiste" style="margin:14px 0 0"><button class="knopf">Speichern</button><button type="button" class="knopf text" onClick={() => schliessen()}>Abbrechen</button></div>
    </form>
  );
}

// ---------------------------------------------------------------- Fixkosten
function PrivatFix() {
  const { daten, aktion } = useApp();
  const fd = daten.aktiv!;
  const z = fd.privat.zuhause ?? { art: 'keiner' as const };
  const zuhauseFix = daten.haushalt.fixkosten.reduce((s, f) => s + proMonat(f), 0);
  const [fest, setFest] = useState(z.betragCent ? euro(z.betragCent, false) : '');
  const setze = (art: 'keiner' | 'haelfte' | 'fest', cent?: number) =>
    aktion('Speichere …', async () => { await daten.privatAendern('Anteil Zuhause', (b) => ({ ...b, zuhause: { art, betragCent: cent } })); return true; });
  return (
    <FixkostenListe liste={fd.privat.fixkosten} speichern={(f: Fixkosten) => daten.privatFixSpeichern(f)} loeschen={(id) => daten.privatFixLoeschen(id)}
      unter="Handy, Versicherungen, Abos, Kredit, Sparplan …"
      extra={
        <div class="karte">
          <h2 style="margin-top:0">Anteil am Zuhause</h2>
          <p class="grau" style="margin:0 0 10px">Zählt monatlich bei deinen Fixkosten mit. Gemeinsame Fixkosten im Zuhause: {euro(zuhauseFix)} pro Monat.</p>
          <div class="segment">
            <a class={z.art === 'keiner' ? 'aktiv' : ''} onClick={() => setze('keiner')}>Nicht mitrechnen</a>
            <a class={z.art === 'haelfte' ? 'aktiv' : ''} onClick={() => setze('haelfte')}>Die Hälfte ({euro(Math.round(zuhauseFix / 2))})</a>
            <a class={z.art === 'fest' ? 'aktiv' : ''} onClick={() => setze('fest', z.betragCent)}>Fester Betrag</a>
          </div>
          {z.art === 'fest' && (
            <div class="leiste" style="margin:12px 0 0;align-items:center">
              <input type="text" inputMode="decimal" value={fest} placeholder="z. B. 800,00" style="max-width:160px" onInput={(e) => setFest((e.target as HTMLInputElement).value)} />
              <span class="grau">€ pro Monat</span>
              <button class="knopf zweit klein-knopf" onClick={() => { try { setze('fest', Math.abs(euroZuCent(fest))); } catch { /* ungültig */ } }}>Übernehmen</button>
            </div>
          )}
        </div>
      } />
  );
}
