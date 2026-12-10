import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import type { Kunde, Position, Rechnung, Steuerfall } from '../kern/typen';
import { EINHEITEN, EU_LAENDER, LAENDER, steuerfallInfo } from '../kern/typen';
import { euro, euroZuCent, kategorieVon, summen, zeileNettoCent } from '../kern/betraege';
import { pruefeRechnung } from '../kern/pruefung';
import { standardText, ZAHLUNGSZIELE, zielTage } from '../kern/texte';
import { TextBaustein } from './textbaustein';
import { PdfVorschau } from '../pdfvorschau';
import { naechsteLfd, rechnungsnummer } from '../kern/nummer';
import { erzeugeXRechnung } from '../kern/erechnung';
import { heute, neueId, plusTage } from '../speicher/daten';
import { pdfUrl } from '../ui';

interface PosEingabe { beschreibung: string; menge: string; einheit: string; preis: string; ustSatz: 19 | 7; rabatt: string }

const leerePos = (): PosEingabe => ({ beschreibung: '', menge: '1', einheit: 'HUR', preis: '', ustSatz: 19, rabatt: '' });

/** Vorschlag für die Steuer anhand des Kundenlandes */
export function steuerVorschlag(k?: Kunde): Steuerfall {
  const land = (k?.land || 'DE').toUpperCase();
  if (land === 'DE' || !k?.istUnternehmen) return 'inland';
  if (EU_LAENDER.includes(land)) return k.ustIdNr ? 'eu_leistung' : 'inland';
  return 'drittland_leistung';
}

function zuPositionen(liste: PosEingabe[]): { positionen: Position[]; fehler: string[] } {
  const positionen: Position[] = [];
  const fehler: string[] = [];
  liste.forEach((p, i) => {
    if (!p.beschreibung.trim() && !p.preis.trim()) return;
    try {
      const pos: Position = { beschreibung: p.beschreibung.trim(), menge: p.menge.trim() || '1', einheit: p.einheit, einzelpreisCent: euroZuCent(p.preis), ustSatz: p.ustSatz, rabattProzent: p.rabatt.trim() || undefined };
      zeileNettoCent(pos);
      positionen.push(pos);
    } catch (e) {
      fehler.push(`Position ${i + 1}: ${(e as Error).message}`);
    }
  });
  return { positionen, fehler };
}

export function RechnungEditor({ id }: { id?: string }) {
  const { daten, aktion, gehe, melde } = useApp();
  const fd = daten.aktiv!;
  const klein = fd.firma.kleinunternehmer;
  const vorhanden = id ? fd.entwuerfe.find((x) => x.id === id) : undefined;
  const params = new URLSearchParams(location.hash.split('?')[1] ?? '');

  const [r, setR] = useState<Rechnung>(() => vorhanden ? structuredClone(vorhanden) : {
    id: id ?? neueId(), art: 'rechnung', status: 'entwurf', datum: heute(), kundeId: '', positionen: [],
    einleitung: standardText(fd.firma, 'einleitung'), zahlungstext: standardText(fd.firma, 'zahlung'), schlusstext: standardText(fd.firma, 'schluss'),
  });
  const [pos, setPos] = useState<PosEingabe[]>(() => (vorhanden?.positionen.length
    ? vorhanden.positionen.map((p) => ({ beschreibung: p.beschreibung, menge: p.menge.replace('.', ','), einheit: p.einheit, preis: euro(p.einzelpreisCent, false), ustSatz: p.ustSatz, rabatt: p.rabattProzent ?? '' }))
    : [leerePos()]));
  const [pruefung, setPruefung] = useState<{ fehler: string[]; hinweise: string[]; erechnung?: string } | null>(null);
  const [vorschau, setVorschau] = useState<Uint8Array>();

  useEffect(() => {
    const k = params.get('kunde');
    if (k && fd.kunden.some((x) => x.id === k)) waehleKunde(k);
  }, []);

  const [zeitraum, setZeitraum] = useState(false);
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
  const kunde = fd.kunden.find((k) => k.id === r.kundeId);
  const land = (kunde?.land || 'DE').toUpperCase();
  const auslandEU = land !== 'DE' && EU_LAENDER.includes(land);
  const drittland = !EU_LAENDER.includes(land);
  const aktuell = (): Rechnung => ({ ...r, positionen });
  const setze = (k: keyof Rechnung) => (e: Event) => setR({ ...r, [k]: (e.target as HTMLInputElement).value || undefined });
  const posSetze = (i: number, k: keyof PosEingabe, v: string) => setPos(pos.map((p, j) => (j === i ? { ...p, [k]: k === 'ustSatz' ? (Number(v) as 19 | 7) : v } : p)));

  async function speichern(still = false) {
    if (posFehler.length || rabattFehler) return melde('fehler', [...posFehler, rabattFehler].filter(Boolean).join('\n'));
    const ok = await aktion('Speichere Entwurf …', async () => { await daten.entwurfSpeichern(aktuell()); return true; });
    if (ok && !still) melde('ok', 'Entwurf gespeichert.');
    if (ok && !id) history.replaceState(null, '', `#/rechnungen/entwurf/${r.id}`);
    return ok;
  }

  async function pruefen() {
    setVorschau(undefined);
    const x = aktuell();
    const kunde = fd.kunden.find((k) => k.id === x.kundeId);
    const p = pruefeRechnung(x, fd.firma, kunde, heute());
    p.fehler.unshift(...posFehler);
    let erechnung: string | undefined;
    if (!p.fehler.length && kunde) {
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
      <div class="kopfzeile"><div><h1>{vorhanden ? 'Rechnungsentwurf' : 'Neue Rechnung'}</h1><p class="unter">Entwurf – bis zum Ausstellen frei änderbar und jederzeit speicherbar.</p></div></div>
      {fd.kunden.length === 0 && <div class="meldung info">Du hast noch keine Kunden. <a onClick={async () => { gehe(`/kunden/neu?zurueck=/rechnungen/entwurf/${r.id}`); }}>Jetzt ersten Kunden anlegen →</a></div>}
      <div class="beleg">
        <div class="beleg-kopf">
          <div class="beleg-empfaenger">
            <label class="beleg-label">Kunde</label>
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
            ) : <div class="anschrift grau">Anschrift erscheint nach Auswahl des Kunden.</div>}
            <a class="hilfe" onClick={async () => { if (await speichern(true)) gehe(`/kunden/neu?zurueck=/rechnungen/entwurf/${r.id}`); }}>+ neuen Kunden anlegen</a>
          </div>

          <div class="beleg-meta">
            <div class="meta-zeile"><span>Rechnungsnr.</span><span class="grau">wird beim Ausstellen vergeben</span></div>
            <div class="meta-zeile"><span>Rechnungsdatum</span><input type="date" value={r.datum} onInput={(e) => setR({ ...r, datum: (e.target as HTMLInputElement).value || heute() })} /></div>
            <div class="meta-zeile"><span>Leistungsdatum</span>
              <div class="von-bis">
                <input type="date" value={r.leistungVon ?? ''} onInput={setze('leistungVon')} title="leer = wie Rechnungsdatum" />
                {(r.leistungBis || zeitraum) ? <><span>–</span><input type="date" value={r.leistungBis ?? ''} onInput={setze('leistungBis')} /></>
                  : <a class="hilfe" onClick={() => setZeitraum(true)}>Zeitraum</a>}
              </div></div>
            <div class="meta-zeile"><span>Zahlbar</span>
              <select value={String(zielTage(r, fd.firma))} onChange={(e) => setR({ ...r, zahlungszielTage: Number((e.target as HTMLSelectElement).value) })}>
                {[...ZAHLUNGSZIELE, ...(ZAHLUNGSZIELE.some((z) => z.tage === zielTage(r, fd.firma)) ? [] : [{ tage: zielTage(r, fd.firma), text: `Innerhalb von ${zielTage(r, fd.firma)} Tagen` }])]
                  .map((z) => <option value={String(z.tage)}>{z.text}</option>)}
              </select></div>
            <div class="meta-zeile"><span>Ihre Referenz</span><input type="text" value={r.ihreReferenz ?? ''} onInput={setze('ihreReferenz')} placeholder="optional" /></div>
            {!klein && <div class="meta-zeile"><span>Rechnungsart</span>
              <select value={r.steuerfall ?? 'inland'} onChange={(e) => setR({ ...r, steuerfall: (e.target as HTMLSelectElement).value as Steuerfall })}>
                <option value="inland">Normale Rechnung (19 % / 7 %)</option>
                {(auslandEU || r.steuerfall === 'eu_leistung' || r.steuerfall === 'eu_lieferung') && <optgroup label="EU-Firmenkunde">
                  <option value="eu_leistung">Dienstleistung – Reverse Charge (0 %)</option>
                  <option value="eu_lieferung">Warenlieferung – innergemeinschaftlich (0 %)</option>
                </optgroup>}
                {(drittland || r.steuerfall === 'ausfuhr' || r.steuerfall === 'drittland_leistung') && <optgroup label="Kunde außerhalb der EU">
                  <option value="drittland_leistung">Dienstleistung – nicht steuerbar (0 %)</option>
                  <option value="ausfuhr">Warenlieferung – Ausfuhr (0 %)</option>
                </optgroup>}
              </select></div>}
          </div>
        </div>
        {!klein && fall.hinweis && <div class="steuer-hinweis"><Icon n="hinweis" groesse={15} /> <span>Auf der Rechnung steht automatisch: „{fall.hinweis}“{kunde && fall.kundeUstIdPflicht && !kunde.ustIdNr ? ' – Achtung: beim Kunden fehlt noch die USt-IdNr.' : ''}</span></div>}

        <div class="beleg-titel">
          <span>Rechnung</span>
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
                {kat === 'S' && <td data-l="USt."><div class="ust-wahl">
                  {[19, 7].map((satz) => <button type="button" class={p.ustSatz === satz ? 'aktiv' : ''} onClick={() => posSetze(i, 'ustSatz', String(satz))}>{satz} %</button>)}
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
            {!klein && kat === 'S' && s.gruppen.map((g) => <div class="grau"><span>zzgl. {g.satz} % USt.</span><span>{euro(g.steuerCent)}</span></div>)}
            {!klein && kat !== 'S' && <div class="grau"><span>Umsatzsteuer 0 %</span><span>{euro(0)}</span></div>}
            {!klein && <div class="gesamt"><span>Gesamtbetrag</span><span>{euro(s.bruttoCent)}</span></div>}
            {klein && <div class="hilfe">Kleinunternehmer: keine Umsatzsteuer (§ 19 UStG)</div>}
          </div>
        </div>

        <>
          <TextBaustein art="zahlung" firma={fd.firma} wert={r.zahlungstext ?? standardText(fd.firma, 'zahlung')} setze={(t) => setR((x) => ({ ...x, zahlungstext: t }))} />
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
        <button class="knopf gross" onClick={pruefen}>Prüfen &amp; ausstellen →</button>
        {vorhanden && <button class="knopf gefahr" style="margin-left:auto" onClick={async () => {
          if (!confirm('Entwurf wirklich löschen?')) return;
          if (await aktion('Lösche Entwurf …', async () => { await daten.entwurfLoeschen(r.id); return true; })) gehe('/rechnungen');
        }}>Entwurf löschen</button>}
      </div>

      {pruefung && (
        <div class="karte">
          <h2>Prüfung vor dem Ausstellen</h2>
          {pruefung.fehler.map((x) => <div class="meldung fehler mit-icon"><Icon n="kreuz" groesse={16} /> {x}</div>)}
          {pruefung.hinweise.map((x) => <div class="meldung warn mit-icon"><Icon n="hinweis" groesse={16} /> {x}</div>)}
          {!pruefung.fehler.length && <div class="meldung ok mit-icon"><Icon n="haken" groesse={16} /> Alle Pflichtangaben nach § 14 UStG sind vorhanden.</div>}
          {pruefung.erechnung && <div class="meldung ok mit-icon"><Icon n="haken" groesse={16} /> {pruefung.erechnung}</div>}
          <p class="hilfe">Beim Ausstellen wird die nächste fortlaufende Rechnungsnummer vergeben. Es entstehen ein <b>ZUGFeRD-PDF</b> (PDF mit
            eingebetteter E-Rechnung – zum Versand an Firmen) und eine <b>XRechnung</b> (XML – für Behörden). Beides wird unveränderlich archiviert.</p>
          <button class="knopf gross" disabled={pruefung.fehler.length > 0} onClick={ausstellen}>Jetzt verbindlich ausstellen</button>
        </div>
      )}
      {vorschau && <PdfVorschau bytes={vorschau} dateiname="Vorschau.pdf" />}
    </>
  );
}
