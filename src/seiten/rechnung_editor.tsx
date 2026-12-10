import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import type { Kunde, Position, Rechnung, Steuerfall } from '../kern/typen';
import { EINHEITEN, EU_LAENDER, STEUERFAELLE, steuerfallInfo } from '../kern/typen';
import { euro, euroZuCent, kategorieVon, summen, zeileNettoCent } from '../kern/betraege';
import { pruefeRechnung } from '../kern/pruefung';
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
  });
  const [pos, setPos] = useState<PosEingabe[]>(() => (vorhanden?.positionen.length
    ? vorhanden.positionen.map((p) => ({ beschreibung: p.beschreibung, menge: p.menge.replace('.', ','), einheit: p.einheit, preis: euro(p.einzelpreisCent, false), ustSatz: p.ustSatz, rabatt: p.rabattProzent ?? '' }))
    : [leerePos()]));
  const [pruefung, setPruefung] = useState<{ fehler: string[]; hinweise: string[]; erechnung?: string } | null>(null);
  const [vorschau, setVorschau] = useState<string>();

  useEffect(() => {
    const k = params.get('kunde');
    if (k && fd.kunden.some((x) => x.id === k)) waehleKunde(k);
  }, []);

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
        const probe = { ...x, nummer: rechnungsnummer(fd.firma, x.datum, naechsteLfd(fd.firma, fd.index.nummernkreis, x.datum)), faelligAm: plusTage(x.datum, fd.firma.zahlungszielTage) };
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
      <div class="karte"><div class="raster">
        <div class="feld s3"><label>Kunde *</label>
          <select value={r.kundeId} onChange={(e) => waehleKunde((e.target as HTMLSelectElement).value)}>
            <option value="">— bitte wählen —</option>
            {fd.kunden.map((k) => <option value={k.id}>{k.name}{k.ort ? ` (${k.ort})` : ''}</option>)}
          </select>
          <a class="hilfe" onClick={async () => { if (await speichern(true)) gehe(`/kunden/neu?zurueck=/rechnungen/entwurf/${r.id}`); }}>+ neuen Kunden anlegen</a>
        </div>
        <div class="feld s1"><label>Rechnungsdatum</label><input type="date" value={r.datum} onInput={(e) => setR({ ...r, datum: (e.target as HTMLInputElement).value || heute() })} /></div>
        <div class="feld s1"><label>Leistung von</label><input type="date" value={r.leistungVon ?? ''} onInput={setze('leistungVon')} /></div>
        <div class="feld s1"><label>Leistung bis</label><input type="date" value={r.leistungBis ?? ''} onInput={setze('leistungBis')} /></div>
        {!klein && <div class="feld s6"><label>Umsatzsteuer</label>
          <div class="steuerwahl">
            {STEUERFAELLE.map((x) => (
              <button type="button" class={`steuerfall ${(r.steuerfall ?? 'inland') === x.wert ? 'aktiv' : ''}`} onClick={() => setR({ ...r, steuerfall: x.wert })}>
                <b>{x.titel}</b><span>{x.kurz}</span>
              </button>
            ))}
          </div>
          {fall.hinweis && <span class="hilfe">Auf der Rechnung steht automatisch: „{fall.hinweis}“{kunde && fall.kundeUstIdPflicht && !kunde.ustIdNr ? ' – Achtung: beim Kunden ist noch keine USt-IdNr. hinterlegt.' : ''}</span>}
        </div>}
        <div class="s6 hilfe">Leistungsdatum leer lassen = Leistung am Rechnungsdatum (wird so auf der Rechnung angegeben).</div>
        <div class="feld s4"><label>Betreff (optional)</label><input type="text" value={r.betreff ?? ''} onInput={setze('betreff')} placeholder="z. B. Webdesign Projekt Sommer" /></div>
        <div class="feld s2"><label>Ihre Referenz / Bestellnr. (optional)</label><input type="text" value={r.ihreReferenz ?? ''} onInput={setze('ihreReferenz')} /></div>
        <div class="feld s6"><label>Einleitungstext (optional)</label><textarea value={r.einleitung ?? ''} onInput={setze('einleitung')} placeholder="z. B. Vielen Dank für Ihren Auftrag. Wir berechnen Ihnen folgende Leistungen:" /></div>
      </div></div>

      <div class="karte">
        <h2>Positionen</h2>
        <table class="pos">
          <tr><th style="width:38%">Beschreibung <span class="hilfe">(1. Zeile = Bezeichnung)</span></th><th style="width:8%">Menge</th><th style="width:11%">Einheit</th><th style="width:13%">Einzelpreis (€ netto)</th>
            <th style="width:8%">Rabatt %</th>{kat === 'S' && <th style="width:8%">USt.</th>}<th class="r" style="width:11%">Gesamt</th><th></th></tr>
          {pos.map((p, i) => {
            let ges = '';
            try { ges = euro(zeileNettoCent({ menge: p.menge || '1', einzelpreisCent: euroZuCent(p.preis), rabattProzent: p.rabatt })); } catch { ges = '–'; }
            return (
              <tr>
                <td class="p-besch" data-l="Beschreibung"><textarea rows={1} value={p.beschreibung} onInput={(e) => posSetze(i, 'beschreibung', (e.target as HTMLTextAreaElement).value)} /></td>
                <td data-l="Menge"><input type="text" value={p.menge} onInput={(e) => posSetze(i, 'menge', (e.target as HTMLInputElement).value)} /></td>
                <td data-l="Einheit"><select value={p.einheit} onChange={(e) => posSetze(i, 'einheit', (e.target as HTMLSelectElement).value)}>
                  {EINHEITEN.map((x) => <option value={x.code}>{x.text}</option>)}</select></td>
                <td data-l="Einzelpreis € netto"><input type="text" value={p.preis} placeholder="0,00" onInput={(e) => posSetze(i, 'preis', (e.target as HTMLInputElement).value)} /></td>
                <td data-l="Rabatt %"><input type="text" value={p.rabatt} placeholder="–" onInput={(e) => posSetze(i, 'rabatt', (e.target as HTMLInputElement).value)} /></td>
                {kat === 'S' && <td data-l="USt."><select value={String(p.ustSatz)} onChange={(e) => posSetze(i, 'ustSatz', (e.target as HTMLSelectElement).value)}>
                  <option value="19">19 %</option><option value="7">7 %</option></select></td>}
                <td class="r p-ges" data-l="Gesamt" style="padding-top:12px">{ges}</td>
                <td class="p-weg"><button type="button" class="weg" title="Entfernen" onClick={() => setPos(pos.length > 1 ? pos.filter((_, j) => j !== i) : [leerePos()])}>×</button></td>
              </tr>
            );
          })}
        </table>
        <button type="button" class="knopf zweit" onClick={() => setPos([...pos, leerePos()])}>+ Position</button>
        <div class="rabatt-zeile">
          <label class="check"><input type="checkbox" checked={!!r.rabatt} onChange={(e) => setR({ ...r, rabatt: (e.target as HTMLInputElement).checked ? { art: 'prozent', wert: '' } : undefined })} />
            <span>Rabatt auf die gesamte Rechnung</span></label>
          {r.rabatt && <>
            <input type="text" style="width:90px" value={r.rabatt.wert} placeholder="z. B. 5" onInput={(e) => setR({ ...r, rabatt: { ...r.rabatt!, wert: (e.target as HTMLInputElement).value } })} />
            <select style="width:auto" value={r.rabatt.art} onChange={(e) => setR({ ...r, rabatt: { ...r.rabatt!, art: (e.target as HTMLSelectElement).value as 'prozent' | 'betrag' } })}>
              <option value="prozent">%</option><option value="betrag">€ (netto)</option></select>
            <input type="text" style="width:220px" value={r.rabatt.text ?? ''} placeholder="Bezeichnung, z. B. Treuerabatt" onInput={(e) => setR({ ...r, rabatt: { ...r.rabatt!, text: (e.target as HTMLInputElement).value || undefined } })} />
            {rabattFehler && <span class="hilfe" style="color:var(--rot)">{rabattFehler}</span>}
          </>}
        </div>
        <div class="summen">
          {s.rabattCent !== 0 && <>
            <div class="grau"><span>Zwischensumme</span><span>{euro(s.positionenCent)}</span></div>
            <div class="grau"><span>abzgl. {r.rabatt?.text || 'Rabatt'}{r.rabatt?.art === 'prozent' ? ` ${r.rabatt.wert} %` : ''}</span><span>{euro(-s.rabattCent)}</span></div>
          </>}
          <div><span>{klein ? 'Gesamtbetrag' : 'Summe netto'}</span><span>{euro(s.nettoCent)}</span></div>
          {!klein && kat === 'S' && s.gruppen.map((g) => <div class="grau"><span>zzgl. {g.satz} % USt.</span><span>{euro(g.steuerCent)}</span></div>)}
          {!klein && kat !== 'S' && <div class="grau"><span>Umsatzsteuer ({fall.kurz})</span><span>{euro(0)}</span></div>}
          {!klein && <div class="gesamt"><span>Gesamtbetrag</span><span>{euro(s.bruttoCent)}</span></div>}
          {klein && <div class="hilfe">Kleinunternehmer: keine Umsatzsteuer (§ 19 UStG)</div>}
        </div>
      </div>

      <div class="karte"><div class="feld"><label>Bemerkung auf der Rechnung (optional)</label>
        <textarea value={r.bemerkung ?? ''} onInput={setze('bemerkung')} /></div></div>

      <div class="leiste">
        <button class="knopf zweit gross" onClick={() => speichern()}>Entwurf speichern</button>
        <button class="knopf zweit gross" onClick={async () => {
          setPruefung(null);
          const b = await aktion('Erzeuge Vorschau …', () => daten.vorschau(aktuell()));
          if (b) setVorschau(pdfUrl(b));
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
      {vorschau && <iframe class="vorschau" src={vorschau} />}
    </>
  );
}
