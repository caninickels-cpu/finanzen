import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import type { Kunde, Position, Produkt, Rechnung, Steuerfall } from '../kern/typen';
import { BEFREIUNGEN, EINHEITEN, einheitText, EU_LAENDER, LAENDER, STEUERFAELLE, steuerfallInfo } from '../kern/typen';
import { euro, euroZuCent, kategorieVon, satzText, summen, zeileNettoCent } from '../kern/betraege';
import { pruefeRechnung } from '../kern/pruefung';
import { standardText, zielTage } from '../kern/texte';
import { TextBaustein } from './textbaustein';
import { PdfVorschau } from '../pdfvorschau';
import { naechsteLfd, rechnungsnummer } from '../kern/nummer';
import { erzeugeXRechnung } from '../kern/erechnung';
import { heute, kundeFuer, neueId, plusTage } from '../speicher/daten';
import { pdfUrl } from '../ui';

interface PosEingabe { beschreibung: string; menge: string; einheit: string; preis: string; ustSatz: number; rabatt: string; ustEigen?: string }

export const ANGEBOT_EINLEITUNG = 'Vielen Dank für Ihre Anfrage. Gerne unterbreiten wir Ihnen folgendes Angebot:';
export const ANGEBOT_SCHLUSS = 'Dieses Angebot ist gültig bis {gueltig}. Wir freuen uns auf Ihren Auftrag!\n\nMit freundlichen Grüßen\n{inhaber}';

const leerePos = (): PosEingabe => ({ beschreibung: '', menge: '1', einheit: 'HUR', preis: '', ustSatz: 19, rabatt: '' });

/** Vorschlag für die Steuer anhand des Kundenlandes */
export function steuerVorschlag(k?: Kunde): Steuerfall {
  const land = (k?.land || 'DE').toUpperCase();
  if (land === 'DE' || !k?.istUnternehmen) return 'inland';
  if (EU_LAENDER.includes(land)) return k.ustIdNr ? 'eu_leistung' : 'inland';
  return 'drittland_leistung';
}

/** Steuersatz einer Eingabezeile: 19/7/0 oder eigener Satz (z. B. "20" oder "25,5") */
function ustAusEingabe(p: PosEingabe): number {
  if (p.ustEigen === undefined) return p.ustSatz;
  const t = p.ustEigen.replace(',', '.').replace('%', '').trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) throw new Error(`Ungültiger Steuersatz: ${p.ustEigen}`);
  return Number(t);
}

function zuPositionen(liste: PosEingabe[]): { positionen: Position[]; fehler: string[] } {
  const positionen: Position[] = [];
  const fehler: string[] = [];
  liste.forEach((p, i) => {
    if (!p.beschreibung.trim() && !p.preis.trim()) return;
    try {
      const pos: Position = { beschreibung: p.beschreibung.trim(), menge: p.menge.trim() || '1', einheit: p.einheit, einzelpreisCent: euroZuCent(p.preis), ustSatz: ustAusEingabe(p), rabattProzent: p.rabatt.trim() || undefined };
      zeileNettoCent(pos);
      positionen.push(pos);
    } catch (e) {
      fehler.push(`Position ${i + 1}: ${(e as Error).message}`);
    }
  });
  return { positionen, fehler };
}

export function RechnungEditor({ id, angebot = false }: { id?: string; angebot?: boolean }) {
  const { daten, aktion, gehe, melde } = useApp();
  const fd = daten.aktiv!;
  const klein = fd.firma.kleinunternehmer;
  const vorhanden = id ? (angebot ? fd.angebote : fd.entwuerfe).find((x) => x.id === id) : undefined;
  const wort = angebot ? 'Angebot' : 'Rechnung';
  const basis = angebot ? '/angebote' : '/rechnungen';
  const params = new URLSearchParams(location.hash.split('?')[1] ?? '');

  const [r, setR] = useState<Rechnung>(() => vorhanden ? structuredClone(vorhanden) : {
    id: id ?? neueId(), art: angebot ? 'angebot' : 'rechnung', status: 'entwurf', datum: heute(), kundeId: '', positionen: [],
    ...(angebot ? {
      gueltigBis: plusTage(heute(), 30), zahlungstext: '',
      einleitung: fd.firma.texte?.angebotEinleitung ?? ANGEBOT_EINLEITUNG,
      schlusstext: fd.firma.texte?.angebotSchluss ?? ANGEBOT_SCHLUSS,
    } : { einleitung: standardText(fd.firma, 'einleitung'), zahlungstext: standardText(fd.firma, 'zahlung'), schlusstext: standardText(fd.firma, 'schluss') }),
  });
  const [pos, setPos] = useState<PosEingabe[]>(() => (vorhanden?.positionen.length
    ? vorhanden.positionen.map((p) => ({ beschreibung: p.beschreibung, menge: p.menge.replace('.', ','), einheit: p.einheit, preis: euro(p.einzelpreisCent, false), ustSatz: Number(p.ustSatz), rabatt: p.rabattProzent ?? '', ustEigen: [19, 7, 0].includes(Number(p.ustSatz)) ? undefined : satzText(Number(p.ustSatz)) }))
    : [leerePos()]));
  const [pruefung, setPruefung] = useState<{ fehler: string[]; hinweise: string[]; erechnung?: string } | null>(null);
  const [vorschau, setVorschau] = useState<Uint8Array>();

  useEffect(() => {
    const k = params.get('kunde');
    if (k && fd.kunden.some((x) => x.id === k)) waehleKunde(k);
  }, []);

  const [zeitraum, setZeitraum] = useState(false);
  const [metaAuf, setMetaAuf] = useState(() => !!(vorhanden?.leistungVon || vorhanden?.leistungBis || vorhanden?.ihreReferenz || (vorhanden && vorhanden.datum !== heute())));
  const [manuell, setManuell] = useState(!!vorhanden?.empfaenger);
  const [alsKunde, setAlsKunde] = useState(false);
  const [suche, setSuche] = useState('');
  const treffer = useMemo(() => {
    const q = suche.trim().toLowerCase();
    const l = q ? fd.kunden.filter((k) => [k.name, k.ort, k.kundennummer, k.email].some((x) => x?.toLowerCase().includes(q))) : fd.kunden;
    return l.slice(0, 6);
  }, [suche, fd.kunden]);
  const neueAdresse = () => { setManuell(true); setR((x) => ({ ...x, kundeId: '', empfaenger: { ...(x.empfaenger ?? leer), name: suche.trim() || x.empfaenger?.name || '' } })); };
  const leer: Kunde = { id: '', kundennummer: '', name: '', strasse: '', plz: '', ort: '', land: 'DE', email: '', istUnternehmen: true };
  const empf = (k: keyof Kunde, v: string | boolean) => setR((x) => {
    const e = { ...(x.empfaenger ?? leer), [k]: v } as Kunde;
    return { ...x, kundeId: '', empfaenger: e, steuerfall: klein ? undefined : (k === 'land' || k === 'ustIdNr' || k === 'istUnternehmen') ? steuerVorschlag(e) : x.steuerfall };
  });
  function waehleKunde(kundeId: string) {
    const k = fd.kunden.find((x) => x.id === kundeId);
    setR((x) => ({ ...x, kundeId, steuerfall: klein ? undefined : steuerVorschlag(k) }));
  }

  const { positionen, fehler: posFehler } = useMemo(() => zuPositionen(pos), [pos]);
  let s = summen({ positionen }, klein);
  let rabattFehler = '';
  try { s = summen({ positionen, steuerfall: r.steuerfall, rabatt: r.rabatt }, klein); } catch (e) { rabattFehler = (e as Error).message; }
  const kat = kategorieVon(r, klein);
  const fall = steuerfallInfo(r.steuerfall);
  const kunde = kundeFuer(r, fd.kunden);
  const land = (kunde?.land || 'DE').toUpperCase();
  const auslandEU = land !== 'DE' && EU_LAENDER.includes(land);
  const drittland = !EU_LAENDER.includes(land);
  const passt = (gruppe: string) => !!kunde && (
    (gruppe === 'Firmenkunde in Deutschland' && land === 'DE' && kunde.istUnternehmen) ||
    (gruppe === 'Firmenkunde in der EU' && auslandEU && !!kunde.ustIdNr) ||
    (gruppe === 'Privatkunde in der EU' && auslandEU && !kunde.ustIdNr) ||
    (gruppe === 'Kunde außerhalb der EU' && drittland));
  const aktuell = (): Rechnung => ({ ...r, positionen });
  const setze = (k: keyof Rechnung) => (e: Event) => setR({ ...r, [k]: (e.target as HTMLInputElement).value || undefined });
  const posSetze = (i: number, k: keyof PosEingabe, v: string) => setPos(pos.map((p, j) => (j === i ? { ...p, [k]: k === 'ustSatz' ? Number(v) : v } : p)));
  const ustWahl = (i: number, v: string) => {
    if (v === 'x') return;
    if (Number(v) > 0 && r.steuerfall && r.steuerfall !== 'inland') setR((x) => ({ ...x, steuerfall: 'inland' }));
    setPos(pos.map((p, j) => (j !== i ? p : { ...p, ustSatz: Number(v), ustEigen: undefined })));
  };
  const nullGrund = (sf: Steuerfall) => {
    setR((x) => ({ ...x, steuerfall: sf }));
    if (sf !== 'inland') setPos(pos.map((p) => ({ ...p, ustSatz: 0, ustEigen: undefined })));
  };

  async function speichern(still = false) {
    if (posFehler.length || rabattFehler) return melde('fehler', [...posFehler, rabattFehler].filter(Boolean).join('\n'));
    if (r.empfaenger && alsKunde) {
      if (!r.empfaenger.name.trim()) return melde('fehler', 'Bitte einen Namen für den Empfänger eingeben.');
      const neu = await aktion('Lege Kunden an …', () => daten.kundeSpeichern({ ...r.empfaenger!, id: neueId(), kundennummer: '' }));
      if (!neu) return false;
      r.kundeId = neu.id; delete r.empfaenger;
      setR({ ...r }); setAlsKunde(false); setManuell(false);
      melde('ok', `„${neu.name}“ als Kunde ${neu.kundennummer} gespeichert.`);
    }
    const ok = await aktion('Speichere Entwurf …', async () => { await (angebot ? daten.angebotSpeichern(aktuell()) : daten.entwurfSpeichern(aktuell())); return true; });
    if (ok && !still) melde('ok', 'Entwurf gespeichert.');
    if (ok && !id) history.replaceState(null, '', `#${basis}/entwurf/${r.id}`);
    return ok;
  }

  // Automatisch speichern – kurz nach der letzten Änderung, nur wenn schon etwas drinsteht
  const [gespeichert, setGespeichert] = useState<'' | 'speichert' | 'ok'>(vorhanden ? 'ok' : '');
  const erster = useMemo(() => ({ wert: true }), []);
  const offen = useMemo<{ speichern?: () => Promise<void> }>(() => ({}), []);
  // Beim Verlassen der Seite noch nicht gespeicherte Änderungen sichern
  useEffect(() => () => { offen.speichern?.().catch(() => undefined); }, []);
  const inhalt = JSON.stringify([r, pos]);
  useEffect(() => {
    if (erster.wert) { erster.wert = false; return; }
    const hatInhalt = pos.some((p) => p.beschreibung.trim() || p.preis.trim()) || !!r.kundeId || !!r.empfaenger?.name;
    if (!hatInhalt || posFehler.length || rabattFehler) return;
    setGespeichert('');
    offen.speichern = () => (angebot ? daten.angebotSpeichern(aktuell()) : daten.entwurfSpeichern(aktuell()));
    const t = setTimeout(async () => {
      offen.speichern = undefined;
      setGespeichert('speichert');
      const ok = await aktion('', async () => { await (angebot ? daten.angebotSpeichern(aktuell()) : daten.entwurfSpeichern(aktuell())); return true; });
      setGespeichert(ok ? 'ok' : '');
      if (ok && !location.hash.includes(r.id)) history.replaceState(null, '', `#${basis}/entwurf/${r.id}`);
    }, 2500);
    return () => clearTimeout(t);
  }, [inhalt]);

  async function pruefen() {
    setVorschau(undefined);
    const x = aktuell();
    const kunde = kundeFuer(x, fd.kunden);
    const p = pruefeRechnung(x, fd.firma, kunde, heute());
    p.fehler.unshift(...posFehler);
    let erechnung: string | undefined;
    if (angebot) { p.fehler = p.fehler.filter((x) => !/Leistungsdatum|Fälligkeit/.test(x)); p.hinweise = p.hinweise.filter((x) => !/ZM|Zusammenfassende/.test(x)); }
    if (!p.fehler.length && kunde && !angebot) {
      await aktion('Erzeuge Test-E-Rechnung …', async () => {
        const probe = { ...x, nummer: rechnungsnummer(fd.firma, x.datum, naechsteLfd(fd.firma, fd.index.nummernkreis, x.datum)), faelligAm: plusTage(x.datum, zielTage(x, fd.firma)) };
        try {
          await erzeugeXRechnung(probe, fd.firma, kunde);
          erechnung = 'E-Rechnung (XRechnung + ZUGFeRD) lässt sich erzeugen. Nach dem Ausstellen prüft GitHub sie zusätzlich automatisch mit dem offiziellen KoSIT-Validator.';
        } catch (e) {
          p.fehler.push(`E-Rechnung konnte nicht erzeugt werden: ${(e as Error).message}`);
        }
      });
    }
    setPruefung({ ...p, erechnung });
    return p;
  }

  // Ein Schritt: prüfen – bei Fehlern anzeigen, sonst nach kurzer Rückfrage ausstellen
  async function losgehen() {
    setVorschau(undefined);
    const p = await pruefen();
    if (p.fehler.length) { setTimeout(() => document.getElementById('pruefung')?.scrollIntoView({ behavior: 'smooth' }), 50); return; }
    await ausstellen(p.hinweise);
  }

  async function ausstellen(hinweise: string[] = []) {
    offen.speichern = undefined;
    if (angebot) {
      if (!(await speichern(true))) return;
      const a = await aktion('Erstelle Angebot …', () => daten.angebotFertigstellen(aktuell()));
      if (a) { melde('ok', `Angebot ${a.nummer} erstellt.`); gehe(`/angebote/${a.id}`); }
      return;
    }
    if (!(await speichern(true))) return;
    const hw = hinweise.length ? `\n\nHinweise:\n• ${hinweise.join('\n• ')}` : '';
    if (!confirm(`Rechnung über ${euro(s.bruttoCent)} jetzt verbindlich ausstellen?\n\nDanach erhält sie eine feste Nummer und kann nicht mehr geändert werden (Korrektur nur per Storno).${hw}`)) return;
    const e = await aktion('Stelle Rechnung aus: Nummer vergeben, ZUGFeRD + XRechnung erzeugen, archivieren …', () => daten.ausstellen(r.id));
    if (e) {
      melde('ok', `Rechnung ${e.nummer} ausgestellt und archiviert.`);
      gehe(`/rechnungen/${e.nummer}`);
    }
  }

  return (
    <>
      <div class="kopfzeile"><div><h1>{vorhanden ? `${wort}sentwurf` : `Neues${angebot ? '' : 'e'} ${wort}`.replace('Neuese', 'Neue')}</h1><p class="unter">{gespeichert === 'speichert' ? 'Speichert …' : gespeichert === 'ok' ? 'Entwurf automatisch gespeichert' : `Entwurf – bis zum ${angebot ? 'Fertigstellen' : 'Ausstellen'} frei änderbar`}</p></div></div>
      {r.angebotNummer && <div class="meldung info">Erstellt aus Angebot {r.angebotNummer}.</div>}
      <div class="beleg">
        <div class="beleg-kopf">
          <div class="beleg-empfaenger">
            <label class="beleg-label">Empfänger</label>
            {kunde && !manuell ? (
              <div class="anschrift gewaehlt">
                <div style="flex:1">
                  <b>{kunde.name}</b>
                  {kunde.zusatz && <div>{kunde.zusatz}</div>}
                  <div>{kunde.strasse}</div>
                  <div>{kunde.plz} {kunde.ort}</div>
                  {kunde.land && kunde.land !== 'DE' && <div>{LAENDER[kunde.land] ?? kunde.land}</div>}
                  {kunde.ustIdNr && <div class="grau">USt-IdNr. {kunde.ustIdNr}</div>}
                </div>
                <button type="button" class="knopf text klein-knopf" onClick={() => { setR({ ...r, kundeId: '' }); setSuche(''); }}>Ändern</button>
              </div>
            ) : !manuell ? (
              <div class="empf-suche">
                <Icon n="suche" groesse={16} />
                <input type="text" value={suche} autoFocus={!vorhanden} placeholder={fd.kunden.length ? 'Kunde suchen oder neuen Namen eingeben …' : 'Name oder Firma des Empfängers …'}
                  onInput={(e) => setSuche((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (treffer[0]) waehleKunde(treffer[0].id); else if (suche.trim()) neueAdresse(); } }} />
                {(suche.trim() || fd.kunden.length > 0) && (
                  <div class="empf-liste">
                    {treffer.map((k) => <button type="button" onClick={() => waehleKunde(k.id)}><b>{k.name}</b><span class="grau">{[k.ort, k.kundennummer].filter(Boolean).join(' · ')}</span></button>)}
                    <button type="button" class="neu" onClick={neueAdresse}><Icon n="plus" groesse={16} /> {suche.trim() ? <>„{suche.trim()}“ als neue Adresse eingeben</> : 'Neue Adresse eingeben'}</button>
                  </div>
                )}
              </div>
            ) : (
              <div class="empf-felder">
                <input type="text" placeholder="Name / Firma *" value={r.empfaenger?.name ?? ''} onInput={(e) => empf('name', (e.target as HTMLInputElement).value)} />
                <input type="text" placeholder="Zusatz (z. B. z. Hd. Frau …)" value={r.empfaenger?.zusatz ?? ''} onInput={(e) => empf('zusatz', (e.target as HTMLInputElement).value)} />
                <input type="text" placeholder="Straße und Hausnr. *" value={r.empfaenger?.strasse ?? ''} onInput={(e) => empf('strasse', (e.target as HTMLInputElement).value)} />
                <div class="plz-ort">
                  <input type="text" placeholder="PLZ *" value={r.empfaenger?.plz ?? ''} onInput={(e) => empf('plz', (e.target as HTMLInputElement).value)} />
                  <input type="text" placeholder="Ort *" value={r.empfaenger?.ort ?? ''} onInput={(e) => empf('ort', (e.target as HTMLInputElement).value)} />
                </div>
                <select value={(r.empfaenger?.land || 'DE').toUpperCase()} onChange={(e) => empf('land', (e.target as HTMLSelectElement).value)}>
                  {Object.entries(LAENDER).sort((a, b) => (a[0] === 'DE' ? -1 : b[0] === 'DE' ? 1 : a[1].localeCompare(b[1], 'de'))).map(([c, n]) => <option value={c}>{n}</option>)}
                </select>
                <input type="email" placeholder="E-Mail (für Versand und E-Rechnung)" value={r.empfaenger?.email ?? ''} onInput={(e) => empf('email', (e.target as HTMLInputElement).value)} />
                <input type="text" placeholder="USt-IdNr. (bei Firmen im EU-Ausland)" value={r.empfaenger?.ustIdNr ?? ''} onInput={(e) => empf('ustIdNr', (e.target as HTMLInputElement).value)} />
                <label class="check"><input type="checkbox" checked={r.empfaenger?.istUnternehmen ?? true} onChange={(e) => empf('istUnternehmen', (e.target as HTMLInputElement).checked)} /><span>Unternehmen (sonst Privatperson)</span></label>
                <label class="check"><input type="checkbox" checked={alsKunde} onChange={(e) => setAlsKunde((e.target as HTMLInputElement).checked)} /><span><b>Als Kunden speichern</b> – dann steht er beim nächsten Mal in der Liste</span></label>
                <a class="hilfe" onClick={() => { setManuell(false); setR({ ...r, empfaenger: undefined }); setSuche(''); }}>{fd.kunden.length ? 'Doch einen gespeicherten Kunden wählen' : 'Verwerfen'}</a>
              </div>
            )}
          </div>

          {!metaAuf ? (
            <button type="button" class="beleg-meta meta-zu" onClick={() => setMetaAuf(true)}>
              <div class="meta-zeile"><span>{angebot ? 'Angebotsdatum' : 'Rechnungsdatum'}</span><b>{r.datum.split('-').reverse().join('.')}</b></div>
              {angebot ? <div class="meta-zeile"><span>Gültig bis</span><b>{(r.gueltigBis ?? '').split('-').reverse().join('.')}</b></div>
                : <div class="meta-zeile"><span>Leistungsdatum</span><b>{r.leistungVon ? r.leistungVon.split('-').reverse().join('.') : 'wie Rechnungsdatum'}</b></div>}
              <div class="meta-zeile"><span>{angebot ? 'Angebotsnr.' : 'Rechnungsnr.'}</span><span class="grau">automatisch</span></div>
              <span class="aendern"><Icon n="stift" groesse={14} /> Ändern</span>
            </button>
          ) : (
          <div class="beleg-meta">
            <div class="meta-zeile"><span>{angebot ? 'Angebotsnr.' : 'Rechnungsnr.'}</span><span class="grau">wird beim {angebot ? 'Fertigstellen' : 'Ausstellen'} vergeben</span></div>
            <div class="meta-zeile"><span>{angebot ? 'Angebotsdatum' : 'Rechnungsdatum'}</span><input type="date" value={r.datum} onInput={(e) => setR({ ...r, datum: (e.target as HTMLInputElement).value || heute() })} /></div>
            {angebot && <div class="meta-zeile"><span>Gültig bis</span><input type="date" value={r.gueltigBis ?? ''} onInput={setze('gueltigBis')} /></div>}
            <div class="meta-zeile"><span>Leistungsdatum</span>
              <div class="von-bis">
                <input type="date" value={r.leistungVon ?? r.datum} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setR({ ...r, leistungVon: v && v !== r.datum ? v : undefined }); }} />
                {(r.leistungBis || zeitraum) ? <><span>–</span><input type="date" value={r.leistungBis ?? ''} onInput={setze('leistungBis')} /></>
                  : <a class="hilfe" onClick={() => setZeitraum(true)}>Zeitraum</a>}
              </div></div>
            <div class="meta-zeile"><span>Ihre Referenz</span><input type="text" value={r.ihreReferenz ?? ''} onInput={setze('ihreReferenz')} placeholder="optional" /></div>

          </div>
          )}
        </div>

        <div class="beleg-titel">
          <span>{wort}</span>
          <input type="text" value={r.betreff ?? ''} onInput={setze('betreff')} placeholder="Betreff hinzufügen (optional)" />
        </div>
        <TextBaustein klappbar art="einleitung" firma={fd.firma} wert={r.einleitung ?? ''} setze={(t) => setR((x) => ({ ...x, einleitung: t }))} />

        <table class="pos">
          <tr><th style="width:4%">Pos.</th><th>Produkt / Leistung</th><th style="width:8%">Menge</th><th style="width:11%">Einheit</th><th style="width:12%">Preis netto</th>
            {!klein && <th style="width:9%">USt.</th>}<th style="width:8%">Rabatt</th><th class="r" style="width:11%">Betrag</th><th style="width:30px"></th></tr>
          {pos.map((p, i) => {
            let ges = '';
            try { ges = euro(zeileNettoCent({ menge: p.menge || '1', einzelpreisCent: euroZuCent(p.preis), rabattProzent: p.rabatt })); } catch { ges = '–'; }
            return (
              <tr>
                <td class="p-nr grau">{i + 1}</td>
                <td class="p-besch" data-l={`Position ${i + 1}`}><textarea rows={1} value={p.beschreibung} placeholder="Bezeichnung (weitere Zeilen = Beschreibung)" onInput={(e) => posSetze(i, 'beschreibung', (e.target as HTMLTextAreaElement).value)} /></td>
                <td data-l="Menge"><input type="text" inputMode="decimal" value={p.menge} onInput={(e) => posSetze(i, 'menge', (e.target as HTMLInputElement).value)} /></td>
                <td data-l="Einheit"><select value={p.einheit} onChange={(e) => posSetze(i, 'einheit', (e.target as HTMLSelectElement).value)}>
                  {EINHEITEN.map((x) => <option value={x.code}>{x.text}</option>)}</select></td>
                <td data-l="Preis netto €"><input type="text" inputMode="decimal" value={p.preis} placeholder="0,00" onInput={(e) => posSetze(i, 'preis', (e.target as HTMLInputElement).value)} /></td>
                {!klein && <td data-l="USt."><div class="ust-feld">
                  <select value={kat !== 'S' ? '0' : p.ustEigen !== undefined ? 'x' : String(p.ustSatz)} onChange={(e) => ustWahl(i, (e.target as HTMLSelectElement).value)}>
                    <option value="19">19 %</option><option value="7">7 %</option><option value="0">0 %</option>
                    {kat === 'S' && p.ustEigen !== undefined && <option value="x">{p.ustEigen} %</option>}
                  </select>
                </div></td>}
                <td data-l="Rabatt %"><input type="text" inputMode="decimal" value={p.rabatt} placeholder="– %" onInput={(e) => posSetze(i, 'rabatt', (e.target as HTMLInputElement).value)} /></td>
                <td class="r p-ges" data-l="Betrag">{ges}</td>
                <td class="p-weg"><button type="button" class="weg" title="Position entfernen" onClick={() => setPos(pos.length > 1 ? pos.filter((_, j) => j !== i) : [leerePos()])}><Icon n="papierkorb" groesse={16} /></button></td>
              </tr>
            );
          })}
        </table>
        <div class="beleg-aktionen">
          <button type="button" class="knopf zweit" onClick={() => setPos([...pos, { ...leerePos(), ustSatz: pos[pos.length - 1]?.ustSatz ?? 19, einheit: pos[pos.length - 1]?.einheit ?? 'HUR' }])}><Icon n="plus" groesse={16} /> Position</button>
          <ProduktWahl pos={pos} setPos={setPos} />
          {!r.rabatt && <button type="button" class="knopf text" onClick={() => setR({ ...r, rabatt: { art: 'prozent', wert: '' } })}><Icon n="plus" groesse={16} /> Rabatt auf Gesamtbetrag</button>}
        </div>
        {!klein && (kat !== 'S' || positionen.some((p) => !Number(p.ustSatz))) && (
          <div class="befreiung-box">
            <label class="beleg-label">0 % Umsatzsteuer – wohin geht die Rechnung?</label>
            <div class="ziel-wahl">
              <button type="button" class={r.steuerfall === 'eu_leistung' ? 'aktiv' : ''} onClick={() => nullGrund('eu_leistung')}>EU-Ausland</button>
              <button type="button" class={r.steuerfall === 'drittland_leistung' ? 'aktiv' : ''} onClick={() => nullGrund('drittland_leistung')}>Drittland (z. B. Schweiz, UK, USA)</button>
              <button type="button" class={kat === 'S' ? 'aktiv' : ''} onClick={() => nullGrund('inland')}>Anderer Grund</button>
            </div>
            {kat !== 'S' && fall.hinweis && <div class="satz-vorschau">Steht automatisch unten auf der Rechnung:<b>„{fall.hinweis}“</b>
              {r.steuerfall === 'eu_leistung' && <span class="hilfe">Dazu kommen eure und die USt-IdNr. des Kunden (Pflicht).{kunde && !kunde.ustIdNr ? ' Achtung: beim Kunden fehlt die USt-IdNr.' : ''}</span>}</div>}
            {kat === 'S' && <>
              <input type="text" list="befreiungen" value={r.befreiung ?? ''} placeholder="z. B. Steuerfreie Leistung gemäß § 4 Nr. 14 UStG (Heilbehandlung)" onInput={setze('befreiung')} />
              <datalist id="befreiungen">{BEFREIUNGEN.map((b) => <option value={b} />)}</datalist>
            </>}
          </div>
        )}

        <div class="beleg-fuss">
          <div class="beleg-links">
            {r.rabatt && <div class="rabatt-box">
              <div class="rabatt-kopf"><b>Rabatt auf Gesamtbetrag</b><a class="hilfe" onClick={() => setR({ ...r, rabatt: undefined })}>entfernen</a></div>
              <div class="rabatt-zeile">
                <input type="text" inputMode="decimal" style="width:90px" value={r.rabatt.wert} placeholder="z. B. 5" onInput={(e) => setR({ ...r, rabatt: { ...r.rabatt!, wert: (e.target as HTMLInputElement).value } })} />
                <div class="ust-wahl">
                  {(['prozent', 'betrag'] as const).map((a) => <button type="button" class={r.rabatt!.art === a ? 'aktiv' : ''} onClick={() => setR({ ...r, rabatt: { ...r.rabatt!, art: a } })}>{a === 'prozent' ? '%' : '€'}</button>)}
                </div>
                <input type="text" value={r.rabatt.text ?? ''} placeholder="Bezeichnung, z. B. Treuerabatt" onInput={(e) => setR({ ...r, rabatt: { ...r.rabatt!, text: (e.target as HTMLInputElement).value || undefined } })} />
              </div>
              {rabattFehler && <span class="hilfe" style="color:var(--rot)">{rabattFehler}</span>}
            </div>}
          </div>
          <div class="summen">
            {s.rabattCent !== 0 && <>
              <div class="grau"><span>Zwischensumme</span><span>{euro(s.positionenCent)}</span></div>
              <div class="grau"><span>abzgl. {r.rabatt?.text || 'Rabatt'}{r.rabatt?.art === 'prozent' ? ` ${r.rabatt.wert} %` : ''}</span><span>{euro(-s.rabattCent)}</span></div>
            </>}
            <div><span>{klein ? 'Gesamtbetrag' : 'Summe netto'}</span><span>{euro(s.nettoCent)}</span></div>
            {!klein && kat === 'S' && s.gruppen.map((g) => <div class="grau"><span>{g.kategorie === 'S' ? `zzgl. ${satzText(g.satz)} % USt.` : 'steuerfrei (0 %)'}</span><span>{euro(g.steuerCent)}</span></div>)}
            {!klein && kat !== 'S' && r.steuerfall !== 'differenz' && <div class="grau"><span>Umsatzsteuer 0 %</span><span>{euro(0)}</span></div>}
            {!klein && r.steuerfall === 'differenz' && <div class="grau"><span>ohne Steuerausweis (§ 25a)</span><span /></div>}
            {!klein && <div class="gesamt"><span>Gesamtbetrag</span><span>{euro(s.bruttoCent)}</span></div>}
            {klein && <div class="hilfe">Kleinunternehmer: keine Umsatzsteuer (§ 19 UStG)</div>}
          </div>
        </div>

        <>
          {!!r.zahlungstext && <TextBaustein art="zahlung" firma={fd.firma} wert={r.zahlungstext} setze={(t) => setR((x) => ({ ...x, zahlungstext: t }))} />}
          {r.bemerkung && <div class="textfeld"><div class="textfeld-kopf"><span>Bemerkung</span></div>
            <textarea class="beleg-text" rows={2} value={r.bemerkung} onInput={setze('bemerkung')} /></div>}
          <TextBaustein klappbar art="schluss" firma={fd.firma} wert={r.schlusstext ?? standardText(fd.firma, 'schluss')} setze={(t) => setR((x) => ({ ...x, schlusstext: t }))} />
        </>
      </div>

      <div class="beleg-leiste">
        <div class="summe"><span class="grau">Gesamt</span><b>{euro(s.bruttoCent)}</b></div>
        <button class="knopf zweit rund" title="PDF-Vorschau" aria-label="PDF-Vorschau" onClick={async () => {
          setPruefung(null);
          const b = await aktion('Erzeuge Vorschau …', () => daten.vorschau(aktuell()));
          if (b) { setVorschau(b); setTimeout(() => document.querySelector('.pdf-vorschau')?.scrollIntoView({ behavior: 'smooth' }), 50); }
        }}><Icon n="auge" groesse={20} /></button>
        <button class="knopf" onClick={losgehen}>{angebot ? 'Angebot erstellen' : 'Ausstellen'} <Icon n="pfeil" groesse={16} /></button>
      </div>
      {vorhanden && <p style="text-align:center;margin:6px 0 0"><a class="hilfe" style="color:var(--rot)" onClick={async () => {
        if (!confirm('Entwurf wirklich löschen?')) return;
        if (await aktion('Lösche Entwurf …', async () => { await (angebot ? daten.angebotLoeschen(r.id) : daten.entwurfLoeschen(r.id)); return true; })) gehe(basis);
      }}>Entwurf löschen</a></p>}

      {pruefung && pruefung.fehler.length > 0 && (
        <div class="karte" id="pruefung">
          <h2>Bitte noch ergänzen</h2>
          {pruefung.fehler.map((x) => <div class="meldung fehler mit-icon"><Icon n="kreuz" groesse={16} /> {x}</div>)}
          {pruefung.hinweise.map((x) => <div class="meldung warn mit-icon"><Icon n="hinweis" groesse={16} /> {x}</div>)}
        </div>
      )}
      {vorschau && <PdfVorschau bytes={vorschau} dateiname="Vorschau.pdf" />}
    </>
  );
}

/** Produkt auswählen → als Position einfügen; aktuelle Positionen als Produkt merken */
function ProduktWahl({ pos, setPos }: { pos: PosEingabe[]; setPos: (p: PosEingabe[]) => void }) {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const [offen, setOffen] = useState(false);
  const [suche, setSuche] = useState('');
  const produkte = [...(fd.firma.produkte ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .filter((p) => !suche.trim() || `${p.name} ${p.details ?? ''}`.toLowerCase().includes(suche.trim().toLowerCase()));
  const einfuegen = (p: Produkt) => {
    const neu: PosEingabe = { ...leerePos(), beschreibung: p.details ? `${p.name}\n${p.details}` : p.name, einheit: p.einheit, preis: euro(p.preisCent, false), ustSatz: p.ustSatz };
    const leereErste = pos.length === 1 && !pos[0].beschreibung.trim() && !pos[0].preis.trim();
    setPos(leereErste ? [neu] : [...pos, neu]);
    setOffen(false); setSuche('');
  };
  const merkbar = pos.filter((p) => p.beschreibung.trim() && p.preis.trim() && !(fd.firma.produkte ?? []).some((x) => x.name === p.beschreibung.split('\n')[0].trim()));
  const merken = async (p: PosEingabe) => {
    const [name, ...rest] = p.beschreibung.trim().split('\n');
    let cent = 0; try { cent = euroZuCent(p.preis); } catch { /* leer */ }
    const neu: Produkt = { id: neueId(), name: name.trim(), details: rest.join(' ').trim() || undefined, einheit: p.einheit, preisCent: cent, ustSatz: p.ustSatz };
    if (await aktion('Speichere Produkt …', async () => { await daten.firmaSpeichern({ ...fd.firma, produkte: [...(fd.firma.produkte ?? []), neu] }); return true; })) melde('ok', `„${neu.name}“ als Produkt gespeichert.`);
    setOffen(false);
  };
  return (
    <div class="menue-anker">
      <button type="button" class="knopf zweit" onClick={() => setOffen(!offen)}><Icon n="paket" groesse={16} /> Produkt</button>
      {offen && <>
        <div class="menue-schleier" onClick={() => setOffen(false)} />
        <div class="menue produkt-menue">
          {(fd.firma.produkte ?? []).length > 5 && <input type="text" class="produkt-suche" placeholder="Produkt suchen …" value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} />}
          {produkte.map((p) => (
            <button type="button" onClick={() => einfuegen(p)}><span class="pname">{p.name}</span><span class="grau">{euro(p.preisCent)} / {einheitText(p.einheit)}</span></button>
          ))}
          {!(fd.firma.produkte ?? []).length && <div class="grau" style="padding:10px 12px;font-size:14px;white-space:normal">Noch keine Produkte gespeichert.</div>}
          {merkbar.length > 0 && <div class="gruppe">Als Produkt merken</div>}
          {merkbar.slice(0, 3).map((p) => <button type="button" onClick={() => merken(p)}><Icon n="plus" groesse={16} /> „{p.beschreibung.split('\n')[0].slice(0, 28)}“</button>)}
          <a class="menue-link" href="#/produkte">Produkte verwalten →</a>
        </div>
      </>}
    </div>
  );
}
