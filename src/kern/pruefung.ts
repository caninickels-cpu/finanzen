/** Prüfung der Pflichtangaben vor dem Ausstellen (§ 14 UStG + XRechnung/EN 16931). */
import type { Firma, Kunde, Rechnung } from './typen';
import { mengeSkaliert } from './betraege';

export interface Pruefergebnis {
  fehler: string[];
  hinweise: string[];
}

const IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

function ibanGueltig(iban: string): boolean {
  const s = iban.replace(/\s/g, '').toUpperCase();
  if (!IBAN_RE.test(s)) return false;
  const umgestellt = s.slice(4) + s.slice(0, 4);
  const zahl = umgestellt.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const ziffer of zahl) rest = (rest * 10 + Number(ziffer)) % 97;
  return rest === 1;
}

export function pruefeFirma(f: Partial<Firma>): string[] {
  const fehler: string[] = [];
  if (!f.name?.trim()) fehler.push('Firmenname fehlt.');
  if (!f.strasse?.trim() || !f.plz?.trim() || !f.ort?.trim()) fehler.push('Anschrift der Firma ist unvollständig.');
  if (!f.steuernummer?.trim() && !f.ustIdNr?.trim())
    fehler.push('Steuernummer oder USt-IdNr. fehlt (§ 14 Abs. 4 UStG).');
  if (f.ustIdNr?.trim() && !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(f.ustIdNr.replace(/\s/g, '')))
    fehler.push('USt-IdNr. hat ein ungültiges Format (z. B. DE123456789).');
  if (!f.telefon?.trim()) fehler.push('Telefonnummer fehlt (Pflicht in der E-Rechnung, BR-DE-6).');
  if (!f.email?.trim() || !f.email.includes('@')) fehler.push('E-Mail-Adresse fehlt (Pflicht in der E-Rechnung, BR-DE-7).');
  if (!f.iban?.trim()) fehler.push('IBAN fehlt (Zahlungsangaben sind Pflicht in der E-Rechnung, BR-DE-1).');
  else if (!ibanGueltig(f.iban)) fehler.push('IBAN ist ungültig (Prüfziffer stimmt nicht).');
  if (f.mail) {
    if (!f.mail.adresse?.includes('@')) fehler.push('E-Mail-Versand: Absender-Adresse fehlt.');
    if (!f.mail.host) fehler.push('E-Mail-Versand: SMTP-Server fehlt.');
    if (!f.mail.kennung) fehler.push('E-Mail-Versand: Kennung fehlt.');
  }
  return fehler;
}

export function pruefeKunde(k: Partial<Kunde>): string[] {
  const fehler: string[] = [];
  if (!k.name?.trim()) fehler.push('Name des Kunden fehlt.');
  if (!k.strasse?.trim() || !k.plz?.trim() || !k.ort?.trim()) fehler.push('Anschrift des Kunden ist unvollständig.');
  if (!k.email?.trim() && !k.leitwegId?.trim())
    fehler.push('Für die E-Rechnung braucht der Kunde eine E-Mail-Adresse oder Leitweg-ID (BT-49).');
  return fehler;
}

export function pruefeRechnung(r: Rechnung, firma: Firma, kunde: Kunde | undefined, heute: string): Pruefergebnis {
  const fehler: string[] = [...pruefeFirma(firma).map((x) => `Firmendaten: ${x}`)];
  const hinweise: string[] = [];
  if (!kunde) fehler.push('Kein Kunde ausgewählt.');
  else fehler.push(...pruefeKunde(kunde).map((x) => `Kunde: ${x}`));
  if (!r.positionen.length) fehler.push('Die Rechnung hat keine Positionen.');
  r.positionen.forEach((p, i) => {
    if (!p.beschreibung.trim()) fehler.push(`Position ${i + 1}: Beschreibung fehlt.`);
    try {
      if (mengeSkaliert(p.menge) === 0n) fehler.push(`Position ${i + 1}: Menge ist 0.`);
    } catch (e) {
      fehler.push(`Position ${i + 1}: ${(e as Error).message}`);
    }
  });
  if (r.leistungVon && r.leistungBis && r.leistungBis < r.leistungVon)
    fehler.push('Leistungszeitraum: Ende liegt vor Beginn.');
  if (r.datum > heute) hinweise.push('Das Rechnungsdatum liegt in der Zukunft.');
  if (r.datum < heute) hinweise.push('Das Rechnungsdatum liegt in der Vergangenheit.');
  if (kunde?.leitwegId && !/^[0-9]{2,12}(-[0-9A-Za-z]{1,30})?-[0-9]{2}$/.test(kunde.leitwegId))
    hinweise.push('Die Leitweg-ID sieht ungewöhnlich aus – bitte mit dem Auftraggeber abgleichen.');
  return { fehler, hinweise };
}
