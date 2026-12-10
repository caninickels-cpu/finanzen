/** Datenmodell. Beträge immer in Cent (Ganzzahl), Mengen als Dezimal-Text ("1.5"). */

export interface Firma {
  id: string;
  name: string;
  inhaber?: string;
  strasse: string;
  plz: string;
  ort: string;
  land: string; // ISO 3166-1 alpha-2, z. B. "DE"
  telefon: string;
  email: string;
  web?: string;
  steuernummer?: string;
  ustIdNr?: string;
  kleinunternehmer: boolean;
  bank?: string;
  iban: string;
  bic?: string;
  praefix: string;
  zahlungszielTage: number;
  fusstext?: string;
}

export interface Kunde {
  id: string;
  kundennummer: string;
  name: string;
  zusatz?: string;
  strasse: string;
  plz: string;
  ort: string;
  land: string;
  email?: string;
  ustIdNr?: string;
  leitwegId?: string;
  istUnternehmen: boolean;
}

export type UstSatz = 19 | 7;

export interface Position {
  beschreibung: string;
  menge: string;
  einheit: string; // UN/ECE Rec. 20 Code, z. B. HUR, C62
  einzelpreisCent: number;
  ustSatz: UstSatz;
}

export type RechnungsArt = 'rechnung' | 'storno';
export type RechnungsStatus = 'entwurf' | 'ausgestellt' | 'storniert';

export interface Rechnung {
  id: string;
  art: RechnungsArt;
  status: RechnungsStatus;
  nummer?: string;
  datum: string; // ISO yyyy-mm-dd
  leistungVon?: string;
  leistungBis?: string;
  faelligAm?: string;
  betreff?: string;
  einleitung?: string;
  bemerkung?: string;
  ihreReferenz?: string; // Bestellnummer o. ä. des Kunden (BT-10, falls keine Leitweg-ID)
  kundeId: string;
  positionen: Position[];
  bezug?: { nummer: string; datum: string }; // bei Storno: Originalrechnung
  /** Abbilder der Stammdaten zum Zeitpunkt des Ausstellens */
  firma?: Firma;
  kunde?: Kunde;
  ausgestelltAm?: string;
  bezahltAm?: string;
}

/** Einheiten nach UN/ECE Recommendation 20 (Pflicht in der E-Rechnung). */
export const EINHEITEN: { code: string; text: string }[] = [
  { code: 'C62', text: 'Stk.' },
  { code: 'HUR', text: 'Std.' },
  { code: 'MIN', text: 'Min.' },
  { code: 'DAY', text: 'Tag(e)' },
  { code: 'WEE', text: 'Woche(n)' },
  { code: 'MON', text: 'Monat(e)' },
  { code: 'LS', text: 'pauschal' },
  { code: 'KMT', text: 'km' },
  { code: 'MTR', text: 'm' },
  { code: 'MTK', text: 'm²' },
  { code: 'KGM', text: 'kg' },
  { code: 'LTR', text: 'l' },
];

export function einheitText(code: string): string {
  return EINHEITEN.find((e) => e.code === code)?.text ?? code;
}
