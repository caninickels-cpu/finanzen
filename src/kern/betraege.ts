/**
 * Exakte Betragsrechnung ohne Fließkomma-Fehler.
 * Mengen werden auf 4 Nachkommastellen skaliert, Beträge in Cent geführt.
 * Umsatzsteuer je Steuersatz auf die Summe der Nettobeträge (EN 16931, BR-CO-17).
 */
import type { Gesamtrabatt, Position, Steuerfall } from './typen';
import { steuerfallInfo } from './typen';

const SKALA = 10000n;

/** "1.234,5" oder "1234.5" -> skalierte Ganzzahl (x 10000) */
export function mengeSkaliert(menge: string): bigint {
  let s = String(menge ?? '').trim().replace(/\s/g, '');
  if (!s) return SKALA;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  // „1.200“ oder „12.500“ = Tausenderpunkt (deutsche Schreibweise), nicht Dezimalpunkt
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`Ungültige Menge: ${menge}`);
  const negativ = s.startsWith('-');
  if (negativ) s = s.slice(1);
  const [ganz, bruch = ''] = s.split('.');
  if (bruch.length > 4) throw new Error(`Menge hat mehr als 4 Nachkommastellen: ${menge}`);
  const wert = BigInt(ganz) * SKALA + BigInt((bruch + '0000').slice(0, 4));
  return negativ ? -wert : wert;
}

/** Normalisierte Mengen-Darstellung für XML: "12.5", "1", "-2" */
export function mengeText(menge: string): string {
  const v = mengeSkaliert(menge);
  const neg = v < 0n;
  const a = neg ? -v : v;
  const ganz = a / SKALA;
  let bruch = (a % SKALA).toString().padStart(4, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + ganz.toString() + (bruch ? '.' + bruch : '');
}

/** Kaufmännisch runden (half away from zero) einer Division a/b für BigInt. */
function rundeDiv(a: bigint, b: bigint): bigint {
  const neg = (a < 0n) !== (b < 0n);
  const aa = a < 0n ? -a : a;
  const bb = b < 0n ? -b : b;
  const q = (aa * 2n + bb) / (bb * 2n);
  return neg ? -q : q;
}

/** "12,5" -> 1250 (Hundertstel-Prozent). Leer = 0. Erlaubt 0–100 mit max. 2 Nachkommastellen. */
export function prozentSkaliert(p?: string): number {
  let s = String(p ?? '').trim().replace(/\s|%/g, '');
  if (!s) return 0;
  s = s.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error(`Ungültiger Prozentwert: ${p}`);
  const [g, b = ''] = s.split('.');
  const v = Number(g) * 100 + Number((b + '00').slice(0, 2));
  if (v > 10000) throw new Error(`Rabatt über 100 %: ${p}`);
  return v;
}

/** "12.5" für XML aus "12,5" */
export function prozentXml(p?: string): string {
  const v = prozentSkaliert(p);
  const g = Math.floor(v / 100), b = String(v % 100).padStart(2, '0').replace(/0+$/, '');
  return b ? `${g}.${b}` : String(g);
}

/** Menge × Einzelpreis (vor Rabatt) */
export function zeileBruttoCent(p: Pick<Position, 'menge' | 'einzelpreisCent'>): number {
  return Number(rundeDiv(mengeSkaliert(p.menge) * BigInt(p.einzelpreisCent), SKALA));
}

/** Rabattbetrag einer Position (gleiches Vorzeichen wie die Zeile) */
export function zeileRabattCent(p: Pick<Position, 'menge' | 'einzelpreisCent' | 'rabattProzent'>): number {
  const bp = prozentSkaliert(p.rabattProzent);
  if (!bp) return 0;
  return Number(rundeDiv(BigInt(zeileBruttoCent(p)) * BigInt(bp), 10000n));
}

/** Nettobetrag der Position nach Positionsrabatt (BT-131) */
export function zeileNettoCent(p: Pick<Position, 'menge' | 'einzelpreisCent' | 'rabattProzent'>): number {
  return zeileBruttoCent(p) - zeileRabattCent(p);
}

export type Kategorie = 'S' | 'E' | 'AE' | 'K' | 'G' | 'O' | 'Z';

export interface SteuerGruppe {
  kategorie: Kategorie;
  satz: number;
  /** Summe der Positionen dieser Gruppe */
  positionenCent: number;
  /** Anteil des Gesamtrabatts */
  rabattCent: number;
  /** Bemessungsgrundlage = Positionen − Rabatt */
  basisCent: number;
  steuerCent: number;
}

export interface Summen {
  positionenCent: number;
  rabattCent: number;
  nettoCent: number;
  ustCent: number;
  bruttoCent: number;
  gruppen: SteuerGruppe[];
}

export interface Berechenbar {
  positionen: Position[];
  steuerfall?: Steuerfall;
  rabatt?: Gesamtrabatt;
}

/** Hauptkategorie der Rechnung (aus der Rechnungsart) */
export function kategorieVon(r: Pick<Berechenbar, 'steuerfall'>, kleinunternehmer: boolean): Kategorie {
  if (kleinunternehmer) return 'E';
  return steuerfallInfo(r.steuerfall).kategorie;
}

/** Kategorie einer einzelnen Position: bei normaler Rechnung je nach Satz S (Steuer) oder E (steuerfrei) */
export function positionsKategorie(p: Pick<Position, 'ustSatz'>, r: Pick<Berechenbar, 'steuerfall'>, kleinunternehmer: boolean): Kategorie {
  const k = kategorieVon(r, kleinunternehmer);
  if (k !== 'S') return k;
  return Number(p.ustSatz) > 0 ? 'S' : 'E';
}

export function satzVon(p: Pick<Position, 'ustSatz'>, kategorie: Kategorie): number {
  return kategorie === 'S' ? Number(p.ustSatz) : 0;
}

/** 25.5 -> "25,5" */
export const satzText = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
/** 25.5 -> "25.5" */
export const satzXml = (n: number) => String(Math.round(n * 100) / 100);

export function summen(r: Berechenbar, kleinunternehmer: boolean): Summen {
  const map = new Map<string, SteuerGruppe>();
  for (const p of r.positionen) {
    const kategorie = positionsKategorie(p, r, kleinunternehmer);
    const satz = satzVon(p, kategorie);
    const key = `${kategorie}${satz}`;
    const g = map.get(key) ?? { kategorie, satz, positionenCent: 0, rabattCent: 0, basisCent: 0, steuerCent: 0 };
    g.positionenCent += zeileNettoCent(p);
    map.set(key, g);
  }
  const gruppen = [...map.values()].sort((a, b) => b.satz - a.satz);
  const positionenCent = gruppen.reduce((s, g) => s + g.positionenCent, 0);

  // Gesamtrabatt auf die Steuergruppen verteilen (BG-20 braucht je Steuersatz einen eigenen Abschlag)
  let rabattCent = 0;
  if (r.rabatt && r.rabatt.wert?.trim()) {
    if (r.rabatt.art === 'prozent') {
      const bp = prozentSkaliert(r.rabatt.wert);
      for (const g of gruppen) g.rabattCent = Number(rundeDiv(BigInt(g.positionenCent) * BigInt(bp), 10000n));
    } else {
      let gesamt = Math.abs(euroZuCent(r.rabatt.wert));
      if (positionenCent < 0) gesamt = -gesamt; // Storno: Vorzeichen folgt der Rechnung
      if (Math.abs(gesamt) > Math.abs(positionenCent)) throw new Error('Der Rabatt ist höher als die Rechnungssumme.');
      let rest = gesamt;
      gruppen.forEach((g, i) => {
        const teil = i === gruppen.length - 1 || !positionenCent ? rest : Number(rundeDiv(BigInt(gesamt) * BigInt(g.positionenCent), BigInt(positionenCent)));
        g.rabattCent = teil;
        rest -= teil;
      });
    }
    rabattCent = gruppen.reduce((s, g) => s + g.rabattCent, 0);
  }
  for (const g of gruppen) {
    g.basisCent = g.positionenCent - g.rabattCent;
    g.steuerCent = Number(rundeDiv(BigInt(g.basisCent) * BigInt(Math.round(g.satz * 100)), 10000n));
  }
  const nettoCent = positionenCent - rabattCent;
  const ustCent = gruppen.reduce((s, g) => s + g.steuerCent, 0);
  return { positionenCent, rabattCent, nettoCent, ustCent, bruttoCent: nettoCent + ustCent, gruppen };
}

/** Cent -> "1234.56" (für XML) */
export function betragXml(cent: number): string {
  const neg = cent < 0;
  const a = Math.abs(cent);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

/** Cent -> "1.234,56 €" */
export function euro(cent: number, zeichen = true): string {
  const neg = cent < 0;
  const a = Math.abs(cent);
  const tausender = Math.floor(a / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '-' : ''}${tausender},${String(a % 100).padStart(2, '0')}${zeichen ? ' €' : ''}`;
}

/** "1.234,56" / "1234.56" / "12" -> Cent */
export function euroZuCent(eingabe: string): number {
  let s = String(eingabe ?? '').trim().replace(/\s|€/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  // „1.200“ oder „12.500“ = Tausenderpunkt (deutsche Schreibweise), nicht Dezimalpunkt
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error(`Ungültiger Betrag: ${eingabe}`);
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  const [ganz, bruch = ''] = s.split('.');
  const cent = Number(ganz) * 100 + Number((bruch + '00').slice(0, 2));
  return neg ? -cent : cent;
}

export function mengeDe(menge: string): string {
  return mengeText(menge).replace('.', ',');
}
