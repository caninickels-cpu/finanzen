import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { auswertung, EUER_KATEGORIEN, nettoUndSteuer, type Betriebsbuchung, type EuerKategorie, buchungsHinweise, kleinunternehmerWarnung, festgeschrieben } from '../kern/euer';
import { heute, neueId } from '../speicher/daten';
import { Icon } from '../icons';
import { BelegFeld } from './belegfeld';
import { belegVerkleinern } from '../kern/bildklein';
import { privatKategorie } from '../kern/privat';
import type { Erkannt } from '../kern/belegerkennung';
import { datum, herunterladen, Unterreiter } from '../ui';

// ---------------------------------------------------- Betriebsausgaben ----
export function Betriebsausgaben() {
  const { daten, aktion } = useApp();
  const fd = daten.aktiv!;
  const p = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const vorbelegt = p.get('neu') ? {
    beschreibung: p.get('text') ?? '', betrag: p.get('betrag') ?? '', datum: p.get('datum') ?? heute(), quelle: p.get('quelle') ?? undefined,
    eingang: p.get('eingang') ?? undefined, pruefung: p.get('pruefung') ?? undefined,
  } : null;
  const [form, setForm] = useState<typeof vorbelegt | Start>(vorbelegt);
  const [jahr, setJahr] = useState(heute().slice(0, 4));
  const liste = fd.betrieb.filter((b) => b.datum.startsWith(jahr));
  const jahre = [...new Set([heute().slice(0, 4), ...fd.betrieb.map((b) => b.datum.slice(0, 4))])].sort().reverse();
  const summe = liste.filter((b) => !EUER_KATEGORIEN.find((k) => k.wert === b.kategorie)?.einnahme).reduce((s, b) => s + b.bruttoCent, 0);

  return (
    <>
      <div class="kopfzeile">
        <div><h1>Ausgaben & Belege</h1><p class="unter">Alles, was die Firma bezahlt hat</p></div>
        <div class="rechts">
          <button class="knopf" onClick={() => setForm({ beschreibung: '', betrag: '', datum: heute() })}><Icon n="plus" groesse={18} /> Ausgabe erfassen</button>
        </div>
      </div>
      <Unterreiter eintraege={[['/ausgaben', 'Ausgaben'], ['/eingang', 'E-Rechnungen empfangen', fd.eingang.length]]} />
      {form && <BuchungFormular start={form} schliessen={() => { setForm(null); history.replaceState(null, '', '#/ausgaben'); }} />}
      <div class="leiste">
        <select value={jahr} onChange={(e) => setJahr((e.target as HTMLSelectElement).value)} style="width:auto">{jahre.map((j) => <option>{j}</option>)}</select>
        <span class="grau">{liste.length} Buchungen · Ausgaben {euro(summe)} brutto</span>
      </div>
      <table class="liste handykarten">
        <tr><th style="width:105px">Bezahlt am</th><th>Beschreibung</th><th>Kategorie</th><th class="r">Brutto</th><th class="r">Vorsteuer</th><th style="width:76px" /></tr>
        {liste.map((b) => {
          const k = EUER_KATEGORIEN.find((x) => x.wert === b.kategorie);
          const { steuer } = nettoUndSteuer(b, fd.firma.kleinunternehmer);
          return (
            <tr>
              <td class="hk-datum">{datum(b.datum)}</td>
              <td class="fett hk-titel">{b.beschreibung}{b.korrigiertDurch && <span class="badge b-storno" style="margin-left:6px">storniert</span>}{b.korrekturZu && <span class="badge b-storno" style="margin-left:6px">Korrektur</span>}{b.monatlich && <span class="badge b-offen" style="margin-left:6px">{b.monatlich.bis ? `monatlich bis ${b.monatlich.bis.split('-').reverse().join('/')}` : 'monatlich'}</span>}{b.aus && <span class="badge" style="margin-left:6px">automatisch</span>}{b.quelle && <div class="klein grau" style="font-weight:400">{b.quelle}</div>}</td>
              <td class="klein hk-neben">{k?.einnahme ? <span class="badge b-bezahlt">Einnahme</span> : null} {k?.text}</td>
              <td class="r zahlen hk-betrag">{euro(b.bruttoCent)}</td>
              <td class="r zahlen grau hk-weg">{steuer ? euro(steuer) : '–'}</td>
              <td class="r hk-aktion" style="white-space:nowrap">
                {b.monatlich && !b.monatlich.bis && <button class="weg" title="Monatliche Wiederholung beenden" onClick={() => confirm(`Monatliche Wiederholung von „${b.beschreibung}“ beenden?\n\nBisherige Buchungen bleiben, ab nächstem Monat wird nichts mehr automatisch gebucht.`) && aktion('Beende Wiederholung …', () => daten.dauerBeenden(b.id))}><Icon n="uhr" groesse={16} /></button>}
                {!b.beleg && !b.aus && !b.korrekturZu && !EUER_KATEGORIEN.find((k) => k.wert === b.kategorie)?.einnahme && <label class="weg beleg-nach" title="Beleg nachreichen (Foto oder PDF)" style="cursor:pointer;display:inline-flex">
                  <Icon n="kamera" groesse={16} />
                  <input type="file" accept="image/*,application/pdf" style="display:none" onChange={async (e) => {
                    const f0 = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = '';
                    if (!f0) return;
                    const f1 = await belegVerkleinern(f0);
                    await aktion('Lege Beleg ab …', async () => daten.belegNachreichen(b.id, { name: f1.name, bytes: new Uint8Array(await f1.arrayBuffer()) }));
                  }} />
                </label>}
                {b.beleg && <button class="weg" title={`Beleg: ${b.belegName}`} onClick={() => aktion('Lade Beleg …', async () => herunterladen(await daten.dateiBytes(b.beleg!), b.belegName ?? 'beleg', ''))}><Icon n="beleg" groesse={16} /></button>}
                {!b.korrekturZu && !b.korrigiertDurch && (festgeschrieben(b.datum, heute())
                  ? <button class="weg" title="Stornieren (Korrekturbuchung)" onClick={() => confirm(`„${b.beschreibung}“ ist festgeschrieben.\n\nEs wird eine Korrekturbuchung mit dem negativen Betrag angelegt, die diese Buchung aufhebt. Das Original bleibt sichtbar.\n\nFortfahren?`) && aktion('Lege Korrekturbuchung an …', () => daten.betriebLoeschen(b.id))}><Icon n="wiederholen" groesse={16} /></button>
                  : <button class="weg" title="Löschen" onClick={() => confirm(`„${b.beschreibung}“ löschen?\n\nDie Löschung wird im Änderungsprotokoll festgehalten.`) && aktion('Lösche …', () => daten.betriebLoeschen(b.id))}><Icon n="papierkorb" groesse={16} /></button>)}
              </td>
            </tr>
          );
        })}
        {!liste.length && <tr><td colSpan={6} class="leer"><div class="gross">Noch keine Ausgaben {jahr}</div>
          Erfasse hier alles, was die Firma bezahlt hat – mit Beleg-Foto oder PDF. Aus Eingangsrechnungen kannst du Ausgaben mit einem Klick übernehmen.</td></tr>}
      </table>
    </>
  );
}

type Start = { beschreibung: string; betrag: string; datum: string; quelle?: string; eingang?: string; pruefung?: string };
function BuchungFormular({ start, schliessen }: { start: Start; schliessen: () => void }) {
  const { daten, aktion, melde } = useApp();
  const klein = daten.aktiv!.firma.kleinunternehmer;
  const eingang = start.eingang ? daten.aktiv!.eingang.find((e) => e.id === start.eingang) : undefined;
  const [beschreibung, setBeschreibung] = useState(start.beschreibung);
  const [betrag, setBetrag] = useState(start.betrag);
  const [tag, setTag] = useState(start.datum);
  const [kategorie, setKategorie] = useState<EuerKategorie>('sonstige');
  const [anlass, setAnlass] = useState('');
  const [teilnehmer, setTeilnehmer] = useState('');
  const [ust, setUst] = useState<0 | 7 | 19>(klein ? 0 : 19);
  const [beleg, setBeleg] = useState<File | null>(null);
  const [autoKat, setAutoKat] = useState(false);
  const [teils, setTeils] = useState(false);
  const [beruflich, setBeruflich] = useState('50');
  const [monatlich, setMonatlich] = useState(false);
  const uebernehmen = (e: Erkannt) => {
    const felder: string[] = [];
    if (e.beschreibung) { setBeschreibung(e.beschreibung); felder.push('Titel'); }
    if (e.bruttoCent) { setBetrag(euro(e.bruttoCent, false)); felder.push('Betrag'); }
    if (e.datum) { setTag(e.datum); felder.push('Datum'); }
    if (e.ustSatz !== undefined && !klein) { setUst(e.ustSatz); felder.push('USt.'); }
    if (e.kategorie) { setKategorie(e.kategorie); setAutoKat(true); felder.push('Kategorie'); } else if (autoKat) setKategorie('sonstige');
    return felder;
  };
  const kat = EUER_KATEGORIEN.find((k) => k.wert === kategorie)!;
  let vorschau = '';
  try { const c = Math.abs(euroZuCent(betrag)); if (c && !klein && ust && !kat.ohneUst) { const n = nettoUndSteuer({ bruttoCent: c, ustSatz: ust }, false); vorschau = `netto ${euro(n.netto)} + Vorsteuer ${euro(n.steuer)}`; } } catch { /* egal */ }

  return (
    <form class="karte" onSubmit={async (e) => {
      e.preventDefault();
      let cent: number;
      try { cent = Math.abs(euroZuCent(betrag)); } catch (x) { return melde('fehler', (x as Error).message); }
      if (!cent || !beschreibung.trim()) return melde('fehler', 'Bitte Beschreibung und Betrag angeben.');
      if (kategorie === 'bewirtung' && (!anlass.trim() || !teilnehmer.trim())) return melde('fehler', 'Bei Bewirtungen sind Anlass und Teilnehmer Pflicht (§ 4 Abs. 5 Nr. 2 EStG).');
      if (beleg && beleg.size > 25_000_000) return melde('fehler', 'Der Beleg ist zu groß (max. 25 MB).');
      // Teils privat: nur der berufliche Anteil geht in die EÜR (auch nur dessen Vorsteuer), der Rest ins Privatbuch
      const pct = teils && !kat.einnahme ? Math.min(99, Math.max(1, Math.round(Number(beruflich.replace(',', '.')) || 0))) : 100;
      const firmaCent = Math.round((cent * pct) / 100);
      const b: Betriebsbuchung = { id: neueId(), datum: tag, beschreibung: beschreibung.trim() + (kategorie === 'bewirtung' ? ` – Anlass: ${anlass.trim()}; Teilnehmer: ${teilnehmer.trim()}` : '') + (pct < 100 ? ` (${pct} % beruflich)` : ''), kategorie, bruttoCent: firmaCent, ustSatz: kat.ohneUst || klein ? 0 : ust, quelle: start.quelle, ...(monatlich && !kat.einnahme ? { monatlich: {} } : {}) };
      // Aus „E-Rechnungen empfangen“ übernommen: die archivierte Original-E-Rechnung ist der Beleg
      if (eingang && !beleg) { b.beleg = eingang.pfad; b.belegName = eingang.originalName; }
      const ok = await aktion('Speichere …', async () => {
        const datei = beleg ? await belegVerkleinern(beleg) : null;
        await daten.betriebSpeichern(b, datei ? { name: datei.name, bytes: new Uint8Array(await datei.arrayBuffer()) } : undefined);
        if (b.monatlich) await daten.dauerbuchungenNachholen(); // rückdatiert? Dann die Monate bis heute gleich nachbuchen
        if (pct < 100) await daten.privatBuchungSpeichern('ausgabe', {
          id: neueId(), datum: tag, text: beschreibung.trim(), betragCent: cent - firmaCent,
          kategorie: privatKategorie(beschreibung) ?? (kategorie === 'telefon' ? 'technik' : kategorie === 'fahrzeug' ? 'auto' : 'sonstiges'),
          notiz: `${100 - pct} % privat von ${euro(cent)} – Beleg liegt bei der Firma`, betriebId: b.id,
        });
        return true;
      });
      if (ok) { melde('ok', 'Gespeichert.'); schliessen(); }
    }}>
      <div class="leiste"><h2 style="margin:0">Ausgabe / Einnahme erfassen</h2>
        <div class="rechts"><button type="button" class="weg" onClick={schliessen} aria-label="Schließen"><Icon n="kreuz" groesse={18} /></button></div></div>
      {start.quelle && <div class="meldung info">Übernommen aus: {start.quelle}{eingang && <> · die archivierte E-Rechnung wird als Beleg verknüpft</>}</div>}
      {start.pruefung === 'fehler' && <div class="meldung warnung">Diese E-Rechnung hat bei der Prüfung Fehler gezeigt. Fordert beim Lieferanten eine korrigierte Rechnung an. Die Vorsteuer bleibt abziehbar, wenn alle Pflichtangaben (Name, Anschrift, Steuernummer, Datum, Leistung, Netto, Steuersatz und -betrag) stimmen.</div>}
      <BelegFeld uebernehmen={uebernehmen} onDatei={setBeleg} />
      <div class="raster">
        <div class="feld s3"><label>Beschreibung</label><input type="text" value={beschreibung} onInput={(e) => setBeschreibung((e.target as HTMLInputElement).value)} placeholder="z. B. Druckerpapier, Adobe-Abo" required /></div>
        <div class="feld s1"><label>Betrag brutto (€)</label><input type="text" inputMode="decimal" value={betrag} onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} placeholder="0,00" required /></div>
        <div class="feld s2"><label>Bezahlt am</label><input type="date" value={tag} onInput={(e) => setTag((e.target as HTMLInputElement).value || heute())} /></div>
        <div class="feld s3"><label>Kategorie</label>
          <select value={kategorie} onChange={(e) => setKategorie((e.target as HTMLSelectElement).value as EuerKategorie)}>
            <optgroup label="Ausgaben">{EUER_KATEGORIEN.filter((k) => !k.einnahme).map((k) => <option value={k.wert}>{k.text}</option>)}</optgroup>
            <optgroup label="Einnahmen (ohne Rechnung)">{EUER_KATEGORIEN.filter((k) => k.einnahme).map((k) => <option value={k.wert}>{k.text}</option>)}</optgroup>
          </select></div>
        {!klein && !kat.ohneUst && <div class="feld s1"><label>Enthaltene USt.</label>
          <select value={String(ust)} onChange={(e) => setUst(Number((e.target as HTMLSelectElement).value) as 0 | 7 | 19)}>
            <option value="19">19 %</option><option value="7">7 %</option><option value="0">keine</option></select></div>}
        {kategorie === 'bewirtung' && <>
          <div class="feld s3"><label>Anlass der Bewirtung *</label><input type="text" value={anlass} onInput={(e) => setAnlass((e.target as HTMLInputElement).value)} placeholder="z. B. Vertragsgespräch Trainingsplan 2027" /></div>
          <div class="feld s3"><label>Teilnehmer (alle, auch du) *</label><input type="text" value={teilnehmer} onInput={(e) => setTeilnehmer((e.target as HTMLInputElement).value)} placeholder="z. B. Carsten Nickels, Max Muster (Firma X)" /></div>
        </>}
        {vorschau && <div class="s6 hilfe">{vorschau}</div>}
        {(() => { let c = 0; try { c = Math.abs(euroZuCent(betrag)); } catch { /* egal */ } const h = c ? buchungsHinweise({ kategorie, bruttoCent: c, ustSatz: kat.ohneUst || klein ? 0 : ust, datum: tag }, klein) : [];
          // Ab 2027 kommen Rechnungen deutscher Firmen über 250 € nach und nach als E-Rechnung (2027 große Lieferanten, ab 2028 alle)
          if (c > 25000 && !eingang && !kat.einnahme && !kat.ohneUst && tag >= '2027-01-01' && (!beleg || !/\.xml$/i.test(beleg.name)))
            h.push('Ab 2027 müssen größere Lieferanten aus Deutschland E-Rechnungen schicken, ab 2028 alle (außer Beträgen bis 250 €). Kam diese Rechnung als XRechnung oder ZUGFeRD, ladet sie unter „E-Rechnungen empfangen“ hoch und übernehmt sie von dort. Ist es ein normales PDF oder Papier, bleibt die Vorsteuer abziehbar, wenn alle Pflichtangaben stimmen – bittet den Lieferanten dann aber um eine E-Rechnung.'); return h.map((x) => <div class="s6 meldung info" style="margin:0">{x}</div>); })()}
        {!kat.einnahme && <div class="feld s6"><label>Nutzung</label>
          <div class="segment chips">
            <a class={!teils ? 'aktiv' : ''} onClick={() => setTeils(false)}>Nur beruflich</a>
            <a class={teils ? 'aktiv' : ''} onClick={() => setTeils(true)}>Teils privat (z. B. Handy, Auto)</a>
          </div></div>}
        {teils && !kat.einnahme && <div class="feld s6 teils-zeile">
          <span>Davon beruflich</span>
          <input type="text" inputMode="numeric" value={beruflich} onInput={(e) => setBeruflich((e.target as HTMLInputElement).value)} style="width:70px;text-align:center" /> <span>%</span>
          {(() => { try { const c = Math.abs(euroZuCent(betrag)); const p = Math.min(99, Math.max(1, Number(beruflich.replace(',', '.')) || 0)); const f = Math.round(c * p / 100); return c ? <span class="grau">→ Firma {euro(f)} · Privat {euro(c - f)}</span> : null; } catch { return null; } })()}
        </div>}
      </div>
      {!kat.einnahme && <label class="schalter-zeile" style="display:flex;gap:10px;align-items:flex-start;margin-top:12px;cursor:pointer">
        <input type="checkbox" checked={monatlich} onChange={(e) => setMonatlich((e.target as HTMLInputElement).checked)} style="width:auto;margin-top:3px" />
        <span><b>Jeden Monat wiederholen</b><span class="grau klein" style="display:block">Für feste Beträge wie Leasingrate, Handyvertrag oder Software-Abo: Die App bucht ab nächstem Monat jeweils am selben Tag automatisch. Den Vertrag als Beleg hier einmal anhängen.</span></span>
      </label>}
      <div class="leiste" style="margin:14px 0 0"><button class="knopf">Speichern</button></div>
    </form>
  );
}

// ------------------------------------------------------------------ EÜR ----
export function Euer() {
  const { daten } = useApp();
  const fd = daten.aktiv!;
  const [jahr, setJahr] = useState(heute().slice(0, 4));
  const jahre = [...new Set([heute().slice(0, 4), ...fd.betrieb.map((b) => b.datum.slice(0, 4)), ...fd.index.rechnungen.filter((r) => r.bezahltAm).map((r) => r.bezahltAm!.slice(0, 4))])].sort().reverse();
  const a = auswertung(jahr, fd.index.rechnungen, fd.betrieb, fd.firma.kleinunternehmer);
  const offenNichtGezahlt = fd.index.rechnungen.filter((r) => r.art === 'rechnung' && r.status === 'ausgestellt' && !r.bezahltAm && r.datum.startsWith(jahr));
  const zeile = (text: string, wert: number, fett = false, einzug = false) => (
    <tr class={fett ? 'summe' : ''}><td style={einzug ? 'padding-left:32px' : ''}>{text}</td><td class="r zahlen">{euro(wert)}</td></tr>
  );

  function csv() {
    const z = [['Bereich', 'Feld in der Anlage EÜR', 'Betrag'].join(';')];
    const add = (b: string, p: string, c: number) => z.push([b, `"${p}"`, euro(c, false)].join(';'));
    for (const x of a.anlageEinnahmen) add('Einnahmen', x.anlage, x.betrag);
    for (const x of a.anlageAusgaben) add(x.hinweis ? 'Info (nicht abziehbar)' : 'Ausgaben', x.anlage, x.betrag);
    add('Ergebnis', 'Gewinn / Verlust', a.ergebnis);
    z.push('', ['Rechnung', 'Bezahlt am', 'Kunde', 'Netto', 'USt'].join(';'));
    for (const r of a.rechnungen) z.push([r.nummer, r.datum, `"${r.kunde}"`, euro(r.netto, false), euro(r.ust, false)].join(';'));
    z.push('', ['Ausgabe', 'Bezahlt am', 'Kategorie', 'Brutto', 'USt-Satz', 'Beleg'].join(';'));
    for (const b of fd.betrieb.filter((x) => x.datum.startsWith(jahr))) z.push([`"${b.beschreibung}"`, b.datum, EUER_KATEGORIEN.find((k) => k.wert === b.kategorie)?.text, euro(b.bruttoCent, false), b.ustSatz, b.belegName ?? ''].join(';'));
    herunterladen('﻿' + z.join('\r\n'), `EÜR ${jahr} ${fd.firma.name}.csv`, 'text/csv');
  }

  return (
    <>
      <div class="kopfzeile">
        <div><h1><span class="nicht-drucken">Auswertung &amp; Export</span><span class="nur-drucken">Einnahmenüberschussrechnung {jahr} · {fd.firma.name}</span></h1><p class="unter nicht-drucken">Einnahmenüberschussrechnung – nach Zahlungseingang und -ausgang</p></div>
        <div class="rechts nicht-drucken">
          <select value={jahr} onChange={(e) => setJahr((e.target as HTMLSelectElement).value)} style="width:auto">{jahre.map((j) => <option>{j}</option>)}</select>
          <button class="knopf zweit" onClick={csv}><Icon n="download" groesse={18} /> CSV-Export</button>
          <button class="knopf zweit" onClick={() => window.print()}><Icon n="drucken" groesse={18} /> Drucken</button>
        </div>
      </div>
      <div class="nicht-drucken"><Unterreiter eintraege={[['/euer', 'EÜR'], ['/archiv', 'Archiv & Export']]} /></div>
      <div class="kacheln" style="grid-template-columns:repeat(3,1fr)">
        <div class="kachel"><div class="lbl">Betriebseinnahmen {jahr}</div><div class="wert" style="color:var(--gruen)">{euro(a.einnahmenGesamt)}</div></div>
        <div class="kachel"><div class="lbl">Betriebsausgaben {jahr}</div><div class="wert">{euro(a.ausgabenGesamt)}</div></div>
        <div class={`kachel betont ${a.ergebnis < 0 ? 'warn' : ''}`}><div class="lbl">{a.ergebnis < 0 ? 'Verlust' : 'Gewinn'}</div><div class="wert">{euro(a.ergebnis)}</div></div>
      </div>
      {fd.firma.kleinunternehmer && (() => { const w = kleinunternehmerWarnung(fd.index.rechnungen, Number(jahr)); return w ? <div class="meldung warn nicht-drucken">{w}</div> : null; })()}
      {offenNichtGezahlt.length > 0 && <div class="meldung info nicht-drucken">{offenNichtGezahlt.length} Rechnung(en) aus {jahr} sind noch nicht als bezahlt markiert und zählen deshalb noch nicht als Einnahme ({euro(offenNichtGezahlt.reduce((s, r) => s + r.bruttoCent, 0))}).</div>}
      <p class="hilfe nicht-drucken" style="margin:0 0 10px">Die Bezeichnungen entsprechen den Feldern der <b>Anlage EÜR</b>. In WISO Steuer sucht ihr das Feld mit genau diesem Namen und tragt den Betrag ein.</p>
      <div class="zwei">
        <div class="karte">
          <h2>Betriebseinnahmen</h2>
          <table class="euer">
            {a.anlageEinnahmen.map((x) => zeile(x.anlage, x.betrag))}
            {!a.anlageEinnahmen.length && <tr><td class="grau">Noch keine bezahlten Rechnungen.</td><td /></tr>}
            {zeile('Summe Betriebseinnahmen', a.einnahmenGesamt, true)}
          </table>
        </div>
        <div class="karte">
          <h2>Betriebsausgaben</h2>
          <table class="euer">
            {a.anlageAusgaben.map((x) => (
              <tr class={x.hinweis ? 'grau' : ''}><td>{x.anlage}{x.hinweis && <div class="klein">{x.hinweis}</div>}</td><td class="r zahlen">{euro(x.betrag)}</td></tr>
            ))}
            {!a.anlageAusgaben.length && <tr><td class="grau">Noch keine Ausgaben erfasst. <a href="#/ausgaben">Ausgaben erfassen</a></td><td /></tr>}
            {zeile('Summe Betriebsausgaben', a.ausgabenGesamt, true)}
          </table>
        </div>
      </div>
      <div class="karte">
        <table class="euer"><tr class="summe gross"><td>{a.ergebnis < 0 ? 'Verlust' : 'Gewinn'} {jahr}</td><td class="r zahlen">{euro(a.ergebnis)}</td></tr></table>
        <p class="hilfe" style="margin:10px 0 0">Abschreibungen (AfA) für Anschaffungen über 800 € netto, private Kfz-Nutzung, Homeoffice-Pauschale u. ä. sind hier nicht enthalten – das ergänzt ihr in WISO Steuer (Anlage EÜR bzw. Anlage AVEÜR).</p>
      </div>
      <h2>Bezahlte Rechnungen {jahr}</h2>
      <table class="liste">
        <tr><th>Rechnung</th><th>Kunde</th><th>Bezahlt am</th><th class="r">Netto</th>{!a.kleinunternehmer && <th class="r">USt.</th>}</tr>
        {a.rechnungen.map((r) => <tr><td class="fett">{r.nummer}</td><td>{r.kunde}</td><td>{datum(r.datum)}</td><td class="r zahlen">{euro(r.netto)}</td>{!a.kleinunternehmer && <td class="r zahlen">{euro(r.ust)}</td>}</tr>)}
        {!a.rechnungen.length && <tr><td colSpan={5} class="leer">Keine bezahlten Rechnungen in {jahr}.</td></tr>}
      </table>
    </>
  );
}
