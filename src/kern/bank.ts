/**
 * Kontoumsätze einlesen (CSV von Commerzbank, Deutsche Bank u. a., CAMT.052/053) und
 * Zahlungseingänge offenen Rechnungen zuordnen.
 */

export interface Umsatz {
  id: string; // stabiler Hash -> keine Dubletten bei erneutem Import
  konto: string; // IBAN oder Bezeichnung des eigenen Kontos
  datum: string; // Buchungstag ISO
  betragCent: number; // + Eingang, - Ausgang
  waehrung: string;
  name: string; // Auftraggeber / Empfänger
  zweck: string; // Verwendungszweck / Buchungstext
  iban?: string; // Gegenkonto
  art?: string; // Umsatzart
  /** Zuordnung */
  rechnung?: string; // Rechnungsnummer
  zuordnung?: 'automatisch' | 'manuell';
  ignoriert?: boolean;
}

export interface ImportErgebnis {
  umsaetze: Umsatz[];
  format: string;
  konto: string;
}

// ------------------------------------------------------------ Hilfen ----
function dekodieren(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  // Viele Bank-Exporte sind Windows-1252 – erkennbar an Ersatzzeichen
  if (utf8.includes('�')) return new TextDecoder('windows-1252').decode(bytes);
  return utf8.replace(/^﻿/, '');
}

function betragDe(s: string): number | null {
  let t = (s ?? '').trim().replace(/\s|€|EUR/g, '');
  if (!t) return null;
  let neg = false;
  if (t.startsWith('-')) { neg = true; t = t.slice(1); }
  if (t.startsWith('+')) t = t.slice(1);
  if (t.endsWith('-')) { neg = true; t = t.slice(0, -1); }
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [g, b = ''] = t.split('.');
  const cent = Number(g) * 100 + Number((b + '00').slice(0, 2));
  return neg ? -cent : cent;
}

function datumDe(s: string): string | null {
  const t = (s ?? '').trim();
  let m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (m) {
    const j = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${j}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** CSV-Zeile mit ; oder , und Anführungszeichen zerlegen. */
function zerlege(zeile: string, trenner: string): string[] {
  const out: string[] = [];
  let feld = '';
  let inQ = false;
  for (let i = 0; i < zeile.length; i++) {
    const c = zeile[i];
    if (inQ) {
      if (c === '"' && zeile[i + 1] === '"') { feld += '"'; i++; }
      else if (c === '"') inQ = false;
      else feld += c;
    } else if (c === '"') inQ = true;
    else if (c === trenner) { out.push(feld); feld = ''; }
    else feld += c;
  }
  out.push(feld);
  return out.map((x) => x.trim());
}

/** CSV in Zeilen trennen, Zeilenumbrüche innerhalb von Anführungszeichen beachten. */
function zeilen(text: string): string[] {
  const out: string[] = [];
  let akt = '';
  let inQ = false;
  for (const c of text) {
    if (c === '"') inQ = !inQ;
    if ((c === '\n') && !inQ) { out.push(akt.replace(/\r$/, '')); akt = ''; }
    else akt += c;
  }
  if (akt.trim()) out.push(akt.replace(/\r$/, ''));
  return out;
}

export function hashId(...teile: (string | number | undefined)[]): string {
  // FNV-1a 64 bit (zwei 32-bit-Hälften) – schnell, deterministisch, reicht für Dubletten-Erkennung
  const s = teile.map((x) => String(x ?? '')).join('|');
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x811c9dc5) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

const IBAN_RE = /\b([A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?)\b/;

// --------------------------------------------------------------- CSV ----
function liesCsv(text: string, dateiname: string): ImportErgebnis {
  const alle = zeilen(text);
  // Kopfzeile suchen (Deutsche Bank hat davor Kontoinfos)
  const kopfIndex = alle.findIndex((z) => /buchung(stag|sdatum)|^"?datum/i.test(z) && /(betrag|umsatz|soll|haben)/i.test(z));
  if (kopfIndex < 0) throw new Error('In der Datei wurde keine Kopfzeile mit „Buchungstag“ und „Betrag“ gefunden. Ist es ein Umsatz-Export aus dem Online-Banking?');
  const kopfZeile = alle[kopfIndex];
  const trenner = (kopfZeile.match(/;/g)?.length ?? 0) >= (kopfZeile.match(/,/g)?.length ?? 0) ? ';' : ',';
  const kopf = zerlege(kopfZeile, trenner).map((x) => x.toLowerCase());
  const spalte = (...muster: RegExp[]) => kopf.findIndex((k) => muster.some((m) => m.test(k)));

  const iDatum = spalte(/^buchungstag$/, /^buchungsdatum$/, /^datum$/, /buchung/);
  const iBetrag = spalte(/^betrag/, /^umsatz$/, /betrag \(/);
  const iSoll = spalte(/^soll/);
  const iHaben = spalte(/^haben/);
  const iName = spalte(/begünstigter|auftraggeber$|^auftraggeber \/|empfänger|zahlungspflichtige|^name/, /beguenstigter/);
  const iZweck = spalte(/verwendungszweck/, /^buchungstext$/, /^text$/);
  const iText = spalte(/^buchungstext$/);
  const iIban = spalte(/^iban$/, /iban auftraggeber/, /iban.*(gegen|empf|auftrag)/, /kontonummer\/iban/);
  const iArt = spalte(/umsatzart|^vorgang/);
  const iWaehrung = spalte(/^währung$|^waehrung$|^currency$/);
  if (iDatum < 0 || (iBetrag < 0 && iSoll < 0 && iHaben < 0)) throw new Error('Datum- oder Betragsspalte nicht erkannt.');

  // Eigene IBAN aus den Kopfzeilen (Deutsche Bank) oder dem Dateinamen
  const vorspann = alle.slice(0, kopfIndex).join(' ');
  const konto = (vorspann.match(IBAN_RE)?.[1] ?? dateiname.match(IBAN_RE)?.[1] ?? '').replace(/\s/g, '') || dateiname.replace(/\.[^.]+$/, '');
  const format = /deutsche bank|^umsätze girokonto/i.test(vorspann) || kopf.includes('begünstigter / auftraggeber') ? 'Deutsche Bank (CSV)'
    : kopf.some((k) => k.includes('auftraggeberkonto')) ? 'Commerzbank (CSV)' : 'CSV';

  const umsaetze: Umsatz[] = [];
  for (const z of alle.slice(kopfIndex + 1)) {
    if (!z.trim()) continue;
    const f = zerlege(z, trenner);
    const datum = datumDe(f[iDatum]);
    if (!datum) continue; // Summenzeilen u. ä. überspringen
    let betrag: number | null = null;
    if (iBetrag >= 0) betrag = betragDe(f[iBetrag]);
    if (betrag === null && (iSoll >= 0 || iHaben >= 0)) {
      const soll = iSoll >= 0 ? betragDe(f[iSoll]) ?? 0 : 0;
      const haben = iHaben >= 0 ? betragDe(f[iHaben]) ?? 0 : 0;
      betrag = haben - Math.abs(soll);
    }
    if (betrag === null) continue;
    let name = iName >= 0 ? f[iName] ?? '' : '';
    let zweck = iZweck >= 0 ? f[iZweck] ?? '' : '';
    if (iText >= 0 && iText !== iZweck && f[iText]) zweck = zweck ? `${zweck} ${f[iText]}` : f[iText];
    // Commerzbank: Name steckt im Buchungstext vor "End-to-End-Ref." bzw. am Anfang
    if (!name && zweck) name = zweck.split(/\s{2,}|End-to-End|Kundenreferenz|Mandatsref|Gläubiger-ID/i)[0].slice(0, 60);
    const iban = (iIban >= 0 ? f[iIban] : zweck.match(IBAN_RE)?.[1] ?? '')?.replace(/\s/g, '') || undefined;
    const waehrung = (iWaehrung >= 0 && f[iWaehrung]) || 'EUR';
    umsaetze.push({
      id: hashId(konto, datum, betrag, zweck, name, iban),
      konto, datum, betragCent: betrag, waehrung, name: name.trim(), zweck: zweck.replace(/\s+/g, ' ').trim(), iban,
      art: iArt >= 0 ? f[iArt] : undefined,
    });
  }
  // Gleiche Buchungen am selben Tag unterscheiden (z. B. zwei identische Überweisungen)
  const gesehen = new Map<string, number>();
  for (const u of umsaetze) {
    const n = (gesehen.get(u.id) ?? 0) + 1;
    gesehen.set(u.id, n);
    if (n > 1) u.id = hashId(u.id, n);
  }
  return { umsaetze, format, konto };
}

// -------------------------------------------------------------- CAMT ----
function liesCamt(text: string): ImportErgebnis {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const alleEl = (el: Element | Document, name: string) => Array.from(el.getElementsByTagNameNS('*', name));
  const erstes = (el: Element | Document | undefined, ...pfad: string[]): Element | undefined => {
    let akt: Element | Document | undefined = el;
    for (const n of pfad) {
      if (!akt) return undefined;
      akt = alleEl(akt, n)[0];
    }
    return akt as Element | undefined;
  };
  const t = (el?: Element) => el?.textContent?.trim() ?? '';
  const stmts = [...alleEl(doc, 'Stmt'), ...alleEl(doc, 'Rpt')];
  if (!stmts.length) throw new Error('Keine CAMT-Kontoauszüge in der Datei gefunden.');
  const umsaetze: Umsatz[] = [];
  let konto = '';
  for (const st of stmts) {
    konto = t(erstes(st, 'Acct', 'IBAN')) || konto;
    for (const e of alleEl(st, 'Ntry')) {
      const amt = erstes(e, 'Amt');
      const cdt = t(erstes(e, 'CdtDbtInd')) === 'CRDT';
      const cent = betragDe(t(amt));
      if (cent === null) continue;
      const betrag = cdt ? Math.abs(cent) : -Math.abs(cent);
      const datum = (t(erstes(e, 'BookgDt', 'Dt')) || t(erstes(e, 'BookgDt', 'DtTm')) || t(erstes(e, 'ValDt', 'Dt'))).slice(0, 10);
      const gegen = cdt ? 'Dbtr' : 'Cdtr';
      const name = t(erstes(e, 'RltdPties', gegen, 'Nm')) || t(erstes(e, 'RltdPties', gegen, 'Pty', 'Nm'));
      const iban = t(erstes(e, 'RltdPties', `${gegen}Acct`, 'IBAN')) || undefined;
      const zweck = [...alleEl(e, 'Ustrd')].map(t).join(' ') || t(erstes(e, 'AddtlNtryInf'));
      const ref = t(erstes(e, 'AcctSvcrRef')) || t(erstes(e, 'EndToEndId'));
      umsaetze.push({
        id: hashId(konto, datum, betrag, zweck, name, ref), konto, datum, betragCent: betrag,
        waehrung: amt?.getAttribute('Ccy') ?? 'EUR', name, zweck: zweck.replace(/\s+/g, ' ').trim(), iban,
        art: t(erstes(e, 'AddtlNtryInf')) || undefined,
      });
    }
  }
  return { umsaetze, format: 'CAMT', konto };
}

export function liesKontoauszug(bytes: Uint8Array, dateiname: string): ImportErgebnis {
  const text = dekodieren(bytes);
  if (/^\s*<\?xml|<Document[\s>]/.test(text.slice(0, 500)) && /camt\.05[234]/.test(text.slice(0, 2000))) return liesCamt(text);
  return liesCsv(text, dateiname);
}

// ---------------------------------------------------------- Abgleich ----
export interface OffenePosten {
  nummer: string;
  bruttoCent: number;
  kundeName: string;
}

const normal = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Rechnungsnummer im Verwendungszweck finden – tolerant gegenüber Leerzeichen/Bindestrichen. */
export function findeNummer(zweck: string, nummern: string[]): string | undefined {
  const z = normal(zweck);
  // längste zuerst (RE-2026-0010 vor RE-2026-001)
  return [...nummern].sort((a, b) => b.length - a.length).find((n) => z.includes(normal(n)));
}

export interface Vorschlag {
  nummer: string;
  sicher: boolean; // true = Nummer + Betrag passen -> automatisch
  grund: string;
}

export function abgleich(u: Umsatz, offen: OffenePosten[]): Vorschlag | undefined {
  if (u.betragCent <= 0 || u.rechnung || u.ignoriert) return undefined;
  const nr = findeNummer(`${u.zweck} ${u.name}`, offen.map((o) => o.nummer));
  if (nr) {
    const o = offen.find((x) => x.nummer === nr)!;
    if (o.bruttoCent === u.betragCent) return { nummer: nr, sicher: true, grund: 'Rechnungsnummer und Betrag stimmen' };
    return { nummer: nr, sicher: false, grund: `Rechnungsnummer gefunden, Betrag weicht ab (${(o.bruttoCent - u.betragCent) / 100} € Differenz)` };
  }
  const gleich = offen.filter((o) => o.bruttoCent === u.betragCent);
  if (gleich.length === 1) {
    const kunde = normal(gleich[0].kundeName).slice(0, 8);
    const passtName = kunde.length >= 4 && normal(`${u.name} ${u.zweck}`).includes(kunde);
    return { nummer: gleich[0].nummer, sicher: false, grund: passtName ? 'Betrag und Kundenname passen' : 'Betrag passt' };
  }
  return undefined;
}
