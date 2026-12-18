/** Prüfung der Pflichtangaben vor dem Ausstellen (§ 14 UStG + XRechnung/EN 16931). */
import type { Firma, Kunde, Rechnung } from './typen';
import { EU_LAENDER, steuerfallInfo } from './typen';
import { mengeSkaliert, prozentSkaliert, summen } from './betraege';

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
  try { summen(r, firma.kleinunternehmer); } catch (e) { fehler.push((e as Error).message); }
  r.positionen.forEach((p, i) => { try { prozentSkaliert(p.rabattProzent); } catch (e) { fehler.push(`Position ${i + 1}: ${(e as Error).message}`); } });
  const sfall = steuerfallInfo(r.steuerfall);
  if (!firma.kleinunternehmer && sfall.satzWaehlbar) {
    for (const [i, p] of r.positionen.entries()) {
      const satz = Number(p.ustSatz);
      if (!(satz >= 0 && satz <= 30)) fehler.push(`Position ${i + 1}: Ungültiger Steuersatz (${p.ustSatz} %).`);
    }
    if (r.positionen.some((p) => !Number(p.ustSatz)) && !r.befreiung?.trim())
      fehler.push('Mindestens eine Position hat 0 % Umsatzsteuer – bitte den Grund angeben (z. B. „Steuerfreie Leistung gemäß § 4 Nr. … UStG“). Für Auslands- und Sonderfälle oben die passende Rechnungsart wählen.');
  }
  if (!firma.kleinunternehmer && r.steuerfall && r.steuerfall !== 'inland') {
    const fall = steuerfallInfo(r.steuerfall);
    const land = (kunde?.land || 'DE').toUpperCase();
    const eu = EU_LAENDER.includes(land) && land !== 'DE';
    if (fall.firmaUstIdPflicht && !firma.ustIdNr?.trim()) fehler.push(`${fall.titel}: In den Firmendaten fehlt eure USt-IdNr. – sie ist hier Pflicht.`);
    if (fall.kundeUstIdPflicht && !kunde?.ustIdNr?.trim()) fehler.push(`${fall.titel}: Beim Kunden fehlt die USt-IdNr. – ohne sie darf keine 0-%-Rechnung gestellt werden.`);
    if (kunde && (r.steuerfall === 'eu_leistung' || r.steuerfall === 'eu_lieferung') && !eu)
      fehler.push(`${fall.titel}: Der Kunde sitzt laut Anschrift nicht in einem anderen EU-Land (Land: ${land}).`);
    if (kunde && (r.steuerfall === 'ausfuhr' || r.steuerfall === 'drittland_leistung') && EU_LAENDER.includes(land))
      fehler.push(`${fall.titel}: Der Kunde sitzt laut Anschrift in der EU (Land: ${land}).`);
    if (r.steuerfall === 'drittland_leistung' && kunde && !kunde.istUnternehmen)
      hinweise.push('Bei Privatkunden außerhalb der EU ist der Leistungsort nicht immer im Ausland – im Zweifel beim Finanzamt nachfragen klären.');
    if (kunde && r.steuerfall === 'bau13b' && land !== 'DE') fehler.push('Bauleistung nach § 13b: Der Kunde muss in Deutschland sitzen.');
    if (kunde && (r.steuerfall === 'fernverkauf' || r.steuerfall === 'edienst')) {
      if (!eu) fehler.push(`${fall.titel}: Der Kunde muss in einem anderen EU-Land sitzen (Land: ${land}).`);
      if (kunde.ustIdNr || kunde.istUnternehmen) hinweise.push('Zielland-Umsatzsteuer gilt für Privatkunden. Bei Firmenkunden mit USt-IdNr. ist meist „Innergemeinschaftliche Leistung/Lieferung“ richtig.');
      if (r.positionen.some((p) => [19, 7].includes(Number(p.ustSatz)))) hinweise.push('Bitte prüfen: Bei Zielland-Umsatzsteuer gilt der Satz des Kundenlandes (z. B. Österreich 20 %), nicht 19 % / 7 %.');
      hinweise.push('Voraussetzung: Registrierung im OSS-Verfahren beim BZSt (über 10.000 € Fernverkäufe/Jahr in die EU).');
    }
    if (r.steuerfall === 'differenz') hinweise.push('Differenzbesteuerung nur für Gebrauchtwaren, die ohne Vorsteuerabzug eingekauft wurden (z. B. von Privatpersonen). Die Steuer auf die Spanne meldet ihr selbst in der Voranmeldung.');
    if (r.steuerfall === 'eu_leistung' || r.steuerfall === 'eu_lieferung')
      hinweise.push('Nicht vergessen: Umsätze an EU-Firmenkunden gehören in die Zusammenfassende Meldung (ZM) beim BZSt.');
  } else if (!firma.kleinunternehmer && kunde && kunde.land && kunde.land.toUpperCase() !== 'DE' && kunde.istUnternehmen) {
    hinweise.push('Der Kunde sitzt im Ausland – soll wirklich deutsche Umsatzsteuer berechnet werden? Sonst oben unter „Steuer“ den Auslandsfall wählen.');
  }
  if (r.leistungVon && r.leistungBis && r.leistungBis < r.leistungVon)
    fehler.push('Leistungszeitraum: Ende liegt vor Beginn.');
  if (r.datum > heute) hinweise.push('Das Rechnungsdatum liegt in der Zukunft.');
  if (r.datum < heute) hinweise.push('Das Rechnungsdatum liegt in der Vergangenheit.');
  if (kunde?.leitwegId && !/^[0-9]{2,12}(-[0-9A-Za-z]{1,30})?-[0-9]{2}$/.test(kunde.leitwegId))
    hinweise.push('Die Leitweg-ID sieht ungewöhnlich aus – bitte mit dem Auftraggeber abgleichen.');
  return { fehler, hinweise };
}
