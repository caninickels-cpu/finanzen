/**
 * Belegpaket für einen Zeitraum (Quartal oder Jahr): Rechnungen, Angebote, Mahnungen,
 * Ausgaben-Belege, Eingangsrechnungen und Übersichten als CSV – zum Herunterladen
 * oder zum Sichern in Google Drive.
 */
import { zipSync } from 'fflate';
import type { Daten, FirmenDaten } from '../speicher/daten';
import { euro } from './betraege';
import { auswertung, EUER_KATEGORIEN } from './euer';
import { MAHNSTUFEN } from './mahnung';

export interface Zeitraum { von: string; bis: string; titel: string; ordner: string }

export function quartal(jahr: number, q: number): Zeitraum {
  const startMonat = (q - 1) * 3 + 1;
  const ende = new Date(Date.UTC(jahr, startMonat + 2, 0)).getUTCDate();
  const m = (n: number) => String(n).padStart(2, '0');
  return { von: `${jahr}-${m(startMonat)}-01`, bis: `${jahr}-${m(startMonat + 2)}-${ende}`, titel: `Q${q} ${jahr}`, ordner: `${jahr}/Q${q}` };
}
export const ganzesJahr = (jahr: number): Zeitraum => ({ von: `${jahr}-01-01`, bis: `${jahr}-12-31`, titel: `Jahr ${jahr}`, ordner: `${jahr}/Gesamtjahr` });

/** Das zuletzt abgeschlossene Quartal */
export function letztesQuartal(heute: string): Zeitraum {
  const j = Number(heute.slice(0, 4)), mon = Number(heute.slice(5, 7));
  const q = Math.floor((mon - 1) / 3) + 1;
  return q === 1 ? quartal(j - 1, 4) : quartal(j, q - 1);
}

const sauber = (t: string) => t.replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
const endung = (p: string) => (p.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? 'pdf').toLowerCase();
const drin = (d: string | undefined, z: Zeitraum) => !!d && d >= z.von && d <= z.bis;
const csv = (zeilen: (string | number)[][]) => new TextEncoder().encode('﻿' + zeilen.map((z) => z.map((x) => {
  const s = String(x ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(';')).join('\r\n') + '\r\n');

export async function belegPaket(daten: Daten, fd: FirmenDaten, z: Zeitraum, fortschritt?: (t: string) => void): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  const holen = async (pfad: string, ziel: string) => {
    try { out[ziel] = await daten.dateiBytes(pfad); } catch { /* fehlende Datei überspringen */ }
  };
  const b = `firmen/${fd.firma.id}`;

  // Ausgestellte Rechnungen (Datum im Zeitraum)
  const rechnungen = fd.index.rechnungen.filter((e) => drin(e.datum, z));
  fortschritt?.(`Rechnungen (${rechnungen.length}) …`);
  for (const e of rechnungen) {
    await holen(`${e.pfad}.pdf`, `Rechnungen/${e.nummer}.pdf`);
    await holen(`${e.pfad}.xml`, `Rechnungen/${e.nummer}_xrechnung.xml`);
  }
  // Mahnungen
  for (const e of fd.index.rechnungen) for (const m of e.mahnungen ?? []) if (drin(m.datum, z))
    await holen(`${m.pfad}.pdf`, `Mahnungen/${m.datum} ${MAHNSTUFEN[m.stufe]} ${e.nummer}.pdf`);
  // Angebote
  for (const a of fd.angebote) if (a.nummer && drin(a.datum, z))
    await holen(`${b}/angebote/${a.datum.slice(0, 4)}/${a.nummer}.pdf`, `Angebote/${a.nummer}.pdf`);
  // Ausgaben mit Beleg
  const ausgaben = fd.betrieb.filter((x) => drin(x.datum, z));
  fortschritt?.(`Ausgaben-Belege (${ausgaben.filter((x) => x.beleg).length}) …`);
  for (const x of ausgaben) if (x.beleg) await holen(x.beleg, `Ausgaben-Belege/${x.datum} ${sauber(x.beschreibung)}.${endung(x.beleg)}`);
  // Eingangsrechnungen
  for (const x of fd.eingang) if (drin(x.datum, z))
    await holen(x.pfad, `Eingangsrechnungen/${x.datum} ${sauber(x.absender)} ${sauber(x.nummer)}.${endung(x.pfad)}`);

  // Übersichten
  const a = auswertung({ von: z.von, bis: z.bis }, fd.index.rechnungen, fd.betrieb, fd.firma.kleinunternehmer);
  const eur: (string | number)[][] = [['Bereich', 'Position', 'Betrag']];
  eur.push(['Einnahmen', a.kleinunternehmer ? 'Umsatzerlöse (Kleinunternehmer)' : 'Umsatzerlöse netto', euro(a.umsatzNetto, false)]);
  if (!a.kleinunternehmer) eur.push(['Einnahmen', 'Vereinnahmte Umsatzsteuer', euro(a.umsatzsteuer, false)]);
  eur.push(['Einnahmen', 'Sonstige Betriebseinnahmen', euro(a.sonstigeEinnahmen, false)], ['Einnahmen', 'Erstattete Umsatzsteuer', euro(a.ustErstattung, false)]);
  for (const x of a.ausgaben) eur.push(['Ausgaben', x.text, euro(x.netto, false)]);
  if (!a.kleinunternehmer) eur.push(['Ausgaben', 'Gezahlte Vorsteuer', euro(a.vorsteuer, false)]);
  eur.push(['Ausgaben', 'An das Finanzamt gezahlte Umsatzsteuer', euro(a.ustZahlungen, false)], ['Ergebnis', 'Gewinn / Verlust', euro(a.ergebnis, false)]);
  eur.push([], ['Einnahme (Rechnung)', 'Bezahlt am', 'Kunde', 'Netto', 'USt']);
  for (const r of a.rechnungen) eur.push([r.nummer, r.datum, r.kunde, euro(r.netto, false), euro(r.ust, false)]);
  eur.push([], ['Ausgabe', 'Bezahlt am', 'Kategorie', 'Brutto', 'USt-Satz', 'Beleg']);
  for (const x of ausgaben) eur.push([x.beschreibung, x.datum, EUER_KATEGORIEN.find((k) => k.wert === x.kategorie)?.text ?? x.kategorie, euro(x.bruttoCent, false), x.ustSatz, x.belegName ?? '']);
  out[`Einnahmen-Ausgaben ${z.titel}.csv`] = csv(eur);

  const buch: (string | number)[][] = [['Nummer', 'Art', 'Status', 'Datum', 'Kunde', 'Netto', 'Brutto', 'Bezahlt am']];
  for (const e of [...rechnungen].reverse()) buch.push([e.nummer, e.art === 'storno' ? 'Storno' : 'Rechnung', e.status, e.datum, e.kundeName, euro(e.nettoCent, false), euro(e.bruttoCent, false), e.bezahltAm ?? '']);
  out[`Rechnungsausgangsbuch ${z.titel}.csv`] = csv(buch);
  return out;
}

export const zippen = (dateien: Record<string, Uint8Array>) => zipSync(dateien, { level: 6 });

function base64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export interface DriveZiel { url: string; schluessel: string }

/** Schickt die Dateien an das eigene Google-Apps-Script, das sie in Google Drive ablegt (in Paketen bis ca. 20 MB). */
export async function inDriveSichern(ziel: DriveZiel, ordner: string, dateien: Record<string, Uint8Array>): Promise<{ neu: number; vorhanden: number }> {
  const pakete: Record<string, Uint8Array>[] = [{}];
  let groesse = 0;
  for (const [name, bytes] of Object.entries(dateien)) {
    if (groesse + bytes.length > 20_000_000 && Object.keys(pakete[pakete.length - 1]).length) { pakete.push({}); groesse = 0; }
    pakete[pakete.length - 1][name] = bytes;
    groesse += bytes.length;
  }
  let neu = 0, vorhanden = 0;
  for (const p of pakete) {
    const r = await fetch(ziel.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ schluessel: ziel.schluessel, ordner, zip: base64(zippen(p)) }),
    });
    let j: any;
    try { j = await r.json(); } catch { throw new Error('Google Drive hat nicht wie erwartet geantwortet – ist die Web-App mit Zugriff „Jeder“ bereitgestellt?'); }
    if (!j.ok) throw new Error(`Google Drive: ${j.fehler ?? 'unbekannter Fehler'}`);
    neu += j.neu ?? 0; vorhanden += j.vorhanden ?? 0;
  }
  return { neu, vorhanden };
}

export async function driveTesten(ziel: DriveZiel): Promise<string> {
  const r = await fetch(ziel.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ schluessel: ziel.schluessel, test: true }) });
  let j: any;
  try { j = await r.json(); } catch { throw new Error('Keine gültige Antwort – bitte die Web-App-URL prüfen (endet auf /exec).'); }
  if (!j.ok) throw new Error(j.fehler ?? 'Verbindung fehlgeschlagen');
  return j.ordner as string;
}

/** Google-Apps-Script, das der Nutzer einmalig in seinem Google-Konto anlegt. */
export const APPS_SCRIPT = `// Finanzen Cani & Dani – Sicherung in Google Drive
// Einmalig unter script.google.com als neues Projekt einfügen (siehe Anleitung in der App).
const HAUPTORDNER = 'Finanzen Cani & Dani – Sicherung';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const geheim = PropertiesService.getScriptProperties().getProperty('SCHLUESSEL');
    if (!geheim || d.schluessel !== geheim) return antwort({ ok: false, fehler: 'Schlüssel stimmt nicht' });
    const wurzel = ordner_(DriveApp.getRootFolder(), [HAUPTORDNER]);
    if (d.test) return antwort({ ok: true, ordner: HAUPTORDNER });
    const ziel = ordner_(wurzel, String(d.ordner).split('/').filter(String));
    const dateien = Utilities.unzip(Utilities.newBlob(Utilities.base64Decode(d.zip), 'application/zip', 'paket.zip'));
    let neu = 0, vorhanden = 0;
    dateien.forEach(function (b) {
      const teile = b.getName().split('/');
      const name = teile.pop();
      const ort = teile.length ? ordner_(ziel, teile) : ziel;
      const alt = ort.getFilesByName(name);
      if (alt.hasNext()) {
        // Übersichten (CSV) immer aktualisieren, Belege nie doppelt anlegen
        if (/\\.csv$/i.test(name)) { while (alt.hasNext()) alt.next().setTrashed(true); }
        else { vorhanden++; return; }
      }
      b.setName(name);
      b.setContentType(typ_(name));
      ort.createFile(b);
      neu++;
    });
    return antwort({ ok: true, neu: neu, vorhanden: vorhanden });
  } catch (err) {
    return antwort({ ok: false, fehler: String(err) });
  }
}

function ordner_(start, pfad) {
  let f = start;
  pfad.forEach(function (teil) {
    const it = f.getFoldersByName(teil);
    f = it.hasNext() ? it.next() : f.createFolder(teil);
  });
  return f;
}

function typ_(name) {
  const e = (name.split('.').pop() || '').toLowerCase();
  return { pdf: 'application/pdf', xml: 'application/xml', csv: 'text/csv', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[e] || 'application/octet-stream';
}

function antwort(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;
