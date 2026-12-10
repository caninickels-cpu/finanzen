import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import type { Kunde, Position, Rechnung, Steuerfall } from '../kern/typen';
import { BEFREIUNGEN, EINHEITEN, EU_LAENDER, LAENDER, STEUERFAELLE, steuerfallInfo } from '../kern/typen';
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
  const [manuell, setManuell] = useState(!!vorhanden?.empfaenger);
  const [alsKunde, setAlsKunde] = useState(false);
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
  const ustWahl = (i: number, v: string) => setPos(pos.map((p, j) => (j !== i ? p : v === 'x' ? { ...p, ustEigen: p.ustEigen ?? '' } : { ...p, ustSatz: Number(v), ustEigen: undefined })));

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
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  }

  async function ausstellen() {
    if (angebot) {
      if (!(await speichern(true))) return;
      const a = await aktion('Erstelle Angebot …', () => daten.angebotFertigstellen(aktuell()));
      if (a) { melde('ok', `Angebot ${a.nummer} erstellt.`); gehe(`/angebote/${a.id}`); }
      return;
    }
    if (!(await speichern(true))) return;
    if (!confirm('Rechnung jetzt verbindlich ausstellen?\n\nDanach erhält sie eine feste Nummer und kann nicht mehr geändert werden (Korrektur nur per Storno).')) return;
    const e = await aktion('Stelle Rechnung aus: Nummer vergeben, ZUGFeRD + XRechnung erzeugen, archivieren …', () => daten.ausstellen(r.id));
    if (e) {
      melde('ok', `Rechnung ${e.nummer} ausgestellt und archiviert.`);
      gehe(`/rechnungen/${e.nummer}`);
    }
  }

  return (
    <>
      <div class="kopfzeile"><div><h1>{vorhanden ? `${wort}sentwurf` : `Neues${angebot ? '' : 'e'} ${wort}`.replace('Neuese', 'Neue')}</h1><p class="unter">Entwurf – bis zum {angebot ? 'Fertigstellen' : 'Ausstellen'} frei änderbar und jederzeit speicherbar.</p></div></div>
      {r.angebotNummer && <div class="meldung info">Erstellt aus Angebot {r.angebotNummer}.</div>}
      {fd.kunden.length === 0 && <div class="meldung info">Du hast noch keine Kunden. <a onClick={async () => { gehe(`/kunden/neu?zurueck=${basis}/entwurf/${r.id}`); }}>Jetzt ersten Kunden anlegen →</a></div>}
      <div class="beleg">
        <div class="beleg-kopf">
          <div class="beleg-empfaenger">
            <div class="empf-kopf">
              <label class="beleg-label">Empfänger</label>
              <div class="ust-wahl">
                <button type="button" class={!manuell ? 'aktiv' : ''} onClick={() => { setManuell(false); setR({ ...r, empfaenger: undefined }); }}>Kunde wählen</button>
                <button type="button" class={manuell ? 'aktiv' : ''} onClick={() => { setManuell(true); setR({ ...r, kundeId: '', empfaenger: r.empfaenger ?? { ...leer } }); }}>Adresse eingeben</button>
              </div>
            </div>
            {!manuell ? <>
              <select value={r.kundeId} onChange={(e) => waehleKunde((e.target as HTMLSelectElement).value)}>
                <option value="">— Kunde wählen —</option>
                {fd.kunden.map((k) => <option value={k.id}>{k.name}{k.ort ? ` (${k.ort})` : ''}</option>)}
              </select>
              {kunde ? (
                <div class="anschrift">
                  <b>{kunde.name}</b>
                  {kunde.zusatz && <div>{kunde.zusatz}</div>}
                  <div>{kunde.strasse}</div>
                  <div>{kunde.plz} {kunde.ort}</div>
                  {kunde.land && kunde.land !== 'DE' && <div>{LAENDER[kunde.land] ?? kunde.land}</div>}
                  {kunde.ustIdNr && <div class="grau">USt-IdNr. {kunde.ustIdNr}</div>}
                </div>
              ) : <div class="anschrift grau">{fd.kunden.length ? 'Anschrift erscheint nach Auswahl des Kunden.' : 'Noch keine Kunden – einfach „Adresse eingeben“ wählen.'}</div>}
            </> : (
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
              </div>
            )}
            {!manuell && <a class="hilfe" onClick={async () => { if (await speichern(true)) gehe(`/kunden/neu?zurueck=${basis}/entwurf/${r.id}`); }}>+ neuen Kunden anlegen</a>}
          </div>

          <div class="beleg-meta">
            <div class="meta-zeile"><span>{angebot ? 'Angebotsnr.' : 'Rechnungsnr.'}</span><span class="grau">wird beim {angebot ? 'Fertigstellen' : 'Ausstellen'} vergeben</span></div>
            <div class="meta-zeile"><span>{angebot ? 'Angebotsdatum' : 'Rechnungsdatum'}</span><input type="date" value={r.datum} onInput={(e) => setR({ ...r, datum: (e.target as HTMLInputElement).value || heute() })} /></div>
            {angebot && <div class="meta-zeile"><span>Gültig bis</span><input type="date" value={r.gueltigBis ?? ''} onInput={setze('gueltigBis')} /></div>}
            <div class="meta-zeile"><span>Leistungsdatum</span>
              <div class="von-bis">
                <input type="date" value={r.leistungVon ?? ''} onInput={setze('leistungVon')} title="leer = wie Rechnungsdatum" />
                {(r.leistungBis || zeitraum) ? <><span>–</span><input type="date" value={r.leistungBis ?? ''} onInput={setze('leistungBis')} /></>
                  : <a class="hilfe" onClick={() => setZeitraum(true)}>Zeitraum</a>}
              </div></div>
            <div class="meta-zeile"><span>Ihre Referenz</span><input type="text" value={r.ihreReferenz ?? ''} onInput={setze('ihreReferenz')} placeholder="optional" /></div>
            {!klein && <div class="meta-zeile"><span>Rechnungsart</span>
              <select value={r.steuerfall ?? 'inland'} onChange={(e) => {
                const sf = (e.target as HTMLSelectElement).value as Steuerfall;
                setR({ ...r, steuerfall: sf });
                // Zielland-Steuer: eigenen Satz je Position anbieten
                if (sf === 'fernverkauf' || sf === 'edienst') setPos(pos.map((p) => ({ ...p, ustEigen: p.ustEigen ?? '' })));
              }}>
                {[...new Set(STEUERFAELLE.map((x) => x.gruppe))].map((g) => {
                  const opts = STEUERFAELLE.filter((x) => x.gruppe === g).map((x) => <option value={x.wert}>{x.titel}</option>);
                  return g ? <optgroup label={g + (passt(g) ? ' – passt zum Kunden' : '')}>{opts}</optgroup> : opts;
                })}
              </select></div>}
          </div>
        </div>
        {!klein && fall.hinweis && <div class="steuer-hinweis"><Icon n="hinweis" groesse={15} /> <span>Auf der Rechnung steht automatisch: „{fall.hinweis}“{kunde && fall.kundeUstIdPflicht && !kunde.ustIdNr ? ' – Achtung: beim Kunden fehlt noch die USt-IdNr.' : ''}</span></div>}

        <div class="beleg-titel">
          <span>{wort}</span>
          <input type="text" value={r.betreff ?? ''} onInput={setze('betreff')} placeholder="Betreff hinzufügen (optional)" />
        </div>
        <TextBaustein art="einleitung" firma={fd.firma} wert={r.einleitung ?? ''} setze={(t) => setR((x) => ({ ...x, einleitung: t }))} />

        <table class="pos">
          <tr><th style="width:4%">Pos.</th><th>Produkt / Leistung</th><th style="width:8%">Menge</th><th style="width:11%">Einheit</th><th style="width:12%">Preis netto</th>
            {kat === 'S' && <th style="width:9%">USt.</th>}<th style="width:8%">Rabatt</th><th class="r" style="width:11%">Betrag</th><th style="width:30px"></th></tr>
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
                {kat === 'S' && <td data-l="USt."><div class="ust-feld">
                  <select value={p.ustEigen !== undefined ? 'x' : String(p.ustSatz)} onChange={(e) => ustWahl(i, (e.target as HTMLSelectElement).value)}>
                    <option value="19">19 %</option><option value="7">7 %</option><option value="0">0 %</option><option value="x">anderer …</option>
                  </select>
                  {p.ustEigen !== undefined && <input type="text" inputMode="decimal" class="ust-eigen" value={p.ustEigen} placeholder="z. B. 20" onInput={(e) => posSetze(i, 'ustEigen', (e.target as HTMLInputElement).value)} />}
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
          {!r.rabatt && <button type="button" class="knopf text" onClick={() => setR({ ...r, rabatt: { art: 'prozent', wert: '' } })}><Icon n="plus" groesse={16} /> Rabatt auf Gesamtbetrag</button>}
        </div>
        {!klein && kat === 'S' && positionen.some((p) => !Number(p.ustSatz)) && (
          <div class="befreiung-box">
            <label class="beleg-label">Grund für 0 % Umsatzsteuer (steht auf der Rechnung)</label>
            <input type="text" list="befreiungen" value={r.befreiung ?? ''} placeholder="z. B. Steuerfreie Leistung gemäß § 4 Nr. 14 UStG (Heilbehandlung)" onInput={setze('befreiung')} />
            <datalist id="befreiungen">{BEFREIUNGEN.map((b) => <option value={b} />)}</datalist>
            <span class="hilfe">Rechnung ins Ausland, Bauleistung, Gebrauchtware oder Photovoltaik? Dann oben die passende <b>Rechnungsart</b> wählen – der Paragraph kommt automatisch.</span>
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
          <TextBaustein art="schluss" firma={fd.firma} wert={r.schlusstext ?? standardText(fd.firma, 'schluss')} setze={(t) => setR((x) => ({ ...x, schlusstext: t }))} />
        </>
      </div>

      <div class="leiste">
        <button class="knopf zweit gross" onClick={() => speichern()}>Entwurf speichern</button>
        <button class="knopf zweit gross" onClick={async () => {
          setPruefung(null);
          const b = await aktion('Erzeuge Vorschau …', () => daten.vorschau(aktuell()));
          if (b) { setVorschau(b); setTimeout(() => document.querySelector('.pdf-vorschau')?.scrollIntoView({ behavior: 'smooth' }), 50); }
        }}>PDF-Vorschau</button>
        <button class="knopf gross" onClick={pruefen}>{angebot ? 'Prüfen & Angebot erstellen →' : 'Prüfen & ausstellen →'}</button>
        {vorhanden && <button class="knopf gefahr" style="margin-left:auto" onClick={async () => {
          if (!confirm('Entwurf wirklich löschen?')) return;
          if (await aktion('Lösche Entwurf …', async () => { await (angebot ? daten.angebotLoeschen(r.id) : daten.entwurfLoeschen(r.id)); return true; })) gehe(basis);
        }}>Entwurf löschen</button>}
      </div>

      {pruefung && (
        <div class="karte">
          <h2>Prüfung vor dem Ausstellen</h2>
          {pruefung.fehler.map((x) => <div class="meldung fehler mit-icon"><Icon n="kreuz" groesse={16} /> {x}</div>)}
          {pruefung.hinweise.map((x) => <div class="meldung warn mit-icon"><Icon n="hinweis" groesse={16} /> {x}</div>)}
          {!pruefung.fehler.length && <div class="meldung ok mit-icon"><Icon n="haken" groesse={16} /> Alle Pflichtangaben nach § 14 UStG sind vorhanden.</div>}
          {pruefung.erechnung && <div class="meldung ok mit-icon"><Icon n="haken" groesse={16} /> {pruefung.erechnung}</div>}
          {angebot ? <p class="hilfe">Das Angebot erhält eine Angebotsnummer und wird als PDF abgelegt. Später machst du daraus mit einem Klick die Rechnung.</p> : <p class="hilfe">Beim Ausstellen wird die nächste fortlaufende Rechnungsnummer vergeben. Es entstehen ein <b>ZUGFeRD-PDF</b> (PDF mit
            eingebetteter E-Rechnung – zum Versand an Firmen) und eine <b>XRechnung</b> (XML – für Behörden). Beides wird unveränderlich archiviert.</p>}
          <button class="knopf gross" disabled={pruefung.fehler.length > 0} onClick={ausstellen}>{angebot ? 'Angebot jetzt erstellen' : 'Jetzt verbindlich ausstellen'}</button>
        </div>
      )}
      {vorschau && <PdfVorschau bytes={vorschau} dateiname="Vorschau.pdf" />}
    </>
  );
}
