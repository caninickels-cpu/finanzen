/**
 * Einnahmenüberschussrechnung (§ 4 Abs. 3 EStG) – Zufluss-/Abflussprinzip.
 * Gegliedert in Anlehnung an die Anlage EÜR. Ersetzt keine steuerliche Beratung.
 */
import type { IndexEintrag } from '../speicher/daten';

export type EuerKategorie =
  | 'waren' | 'fremd' | 'raum' | 'telefon' | 'buero' | 'software' | 'fahrzeug' | 'reise' | 'werbung'
  | 'fortbildung' | 'versicherung' | 'gwg' | 'bank' | 'beratung' | 'sonstige' | 'ust_zahlung'
  | 'einnahme_sonstige' | 'ust_erstattung';

export const EUER_KATEGORIEN: { wert: EuerKategorie; text: string; einnahme?: boolean; ohneUst?: boolean }[] = [
  { wert: 'waren', text: 'Waren, Material, Rohstoffe' },
  { wert: 'fremd', text: 'Fremdleistungen' },
  { wert: 'raum', text: 'Miete & Raumkosten' },
  { wert: 'telefon', text: 'Telefon & Internet' },
  { wert: 'buero', text: 'Büromaterial & Porto' },
  { wert: 'software', text: 'Software & Lizenzen' },
  { wert: 'fahrzeug', text: 'Fahrzeugkosten' },
  { wert: 'reise', text: 'Reisekosten' },
  { wert: 'werbung', text: 'Werbung & Marketing' },
  { wert: 'fortbildung', text: 'Fortbildung & Fachliteratur' },
  { wert: 'versicherung', text: 'Versicherungen & Beiträge', ohneUst: true },
  { wert: 'gwg', text: 'Geringwertige Wirtschaftsgüter (bis 800 € netto)' },
  { wert: 'bank', text: 'Bank- & Kontoführungsgebühren', ohneUst: true },
  { wert: 'beratung', text: 'Rechts- & Steuerberatung' },
  { wert: 'sonstige', text: 'Sonstige Betriebsausgaben' },
  { wert: 'ust_zahlung', text: 'An das Finanzamt gezahlte Umsatzsteuer', ohneUst: true },
  { wert: 'einnahme_sonstige', text: 'Sonstige Betriebseinnahmen', einnahme: true },
  { wert: 'ust_erstattung', text: 'Vom Finanzamt erstattete Umsatzsteuer', einnahme: true, ohneUst: true },
];

export interface Betriebsbuchung {
  id: string;
  datum: string; // Tag der Zahlung (Abfluss/Zufluss)
  beschreibung: string;
  kategorie: EuerKategorie;
  bruttoCent: number; // positiv
  ustSatz: 0 | 7 | 19;
  beleg?: string; // Pfad im Daten-Repository
  belegName?: string;
  quelle?: string; // z. B. "Eingang: RE-123 von X"
}

export function nettoUndSteuer(b: Pick<Betriebsbuchung, 'bruttoCent' | 'ustSatz'>, kleinunternehmer: boolean): { netto: number; steuer: number } {
  if (kleinunternehmer || !b.ustSatz) return { netto: b.bruttoCent, steuer: 0 };
  const netto = Math.round((b.bruttoCent * 100) / (100 + b.ustSatz));
  return { netto, steuer: b.bruttoCent - netto };
}

export interface EuerAuswertung {
  jahr: string;
  kleinunternehmer: boolean;
  umsatzNetto: number; // Zeile: Betriebseinnahmen (netto bzw. brutto bei KU)
  umsatzsteuer: number; // vereinnahmte USt
  sonstigeEinnahmen: number;
  ustErstattung: number;
  einnahmenGesamt: number;
  ausgaben: { kategorie: EuerKategorie; text: string; netto: number }[];
  vorsteuer: number;
  ustZahlungen: number;
  ausgabenGesamt: number;
  ergebnis: number;
  rechnungen: { nummer: string; datum: string; kunde: string; netto: number; ust: number }[];
}

/** Rechnungen zählen im Jahr des Zahlungseingangs (bezahltAm). */
/** Zeitraum: Jahr ("2026") oder von–bis (ISO, jeweils einschließlich) */
export type EuerZeitraum = string | { von: string; bis: string };
const drin = (d: string | undefined, z: EuerZeitraum) => !!d && (typeof z === 'string' ? d.startsWith(z) : d >= z.von && d <= z.bis);

export function auswertung(zeitraum: EuerZeitraum, rechnungen: IndexEintrag[], buchungen: Betriebsbuchung[], kleinunternehmer: boolean): EuerAuswertung {
  const jahr = typeof zeitraum === 'string' ? zeitraum : `${zeitraum.von} – ${zeitraum.bis}`;
  const bezahlt = rechnungen.filter((r) => r.art === 'rechnung' && drin(r.bezahltAm, zeitraum));
  const liste = bezahlt.map((r) => ({ nummer: r.nummer, datum: r.bezahltAm!, kunde: r.kundeName, netto: r.nettoCent, ust: r.bruttoCent - r.nettoCent }));
  const umsatzNetto = liste.reduce((s, r) => s + r.netto, 0);
  const umsatzsteuer = liste.reduce((s, r) => s + r.ust, 0);
  const imJahr = buchungen.filter((b) => drin(b.datum, zeitraum));
  let sonstigeEinnahmen = 0, ustErstattung = 0, vorsteuer = 0, ustZahlungen = 0;
  const proKat = new Map<EuerKategorie, number>();
  for (const b of imJahr) {
    const { netto, steuer } = nettoUndSteuer(b, kleinunternehmer);
    if (b.kategorie === 'einnahme_sonstige') { sonstigeEinnahmen += netto; vorsteuer -= 0; continue; }
    if (b.kategorie === 'ust_erstattung') { ustErstattung += b.bruttoCent; continue; }
    if (b.kategorie === 'ust_zahlung') { ustZahlungen += b.bruttoCent; continue; }
    proKat.set(b.kategorie, (proKat.get(b.kategorie) ?? 0) + netto);
    vorsteuer += steuer;
  }
  const ausgaben = EUER_KATEGORIEN.filter((k) => proKat.has(k.wert)).map((k) => ({ kategorie: k.wert, text: k.text, netto: proKat.get(k.wert)! }));
  const einnahmenGesamt = umsatzNetto + umsatzsteuer + sonstigeEinnahmen + ustErstattung;
  const ausgabenGesamt = ausgaben.reduce((s, a) => s + a.netto, 0) + vorsteuer + ustZahlungen;
  return {
    jahr, kleinunternehmer, umsatzNetto, umsatzsteuer, sonstigeEinnahmen, ustErstattung, einnahmenGesamt,
    ausgaben, vorsteuer, ustZahlungen, ausgabenGesamt, ergebnis: einnahmenGesamt - ausgabenGesamt, rechnungen: liste,
  };
}
