/**
 * Exakte Betragsrechnung ohne Fließkomma-Fehler.
 * Mengen werden auf 4 Nachkommastellen skaliert, Beträge in Cent geführt.
 * Umsatzsteuer je Steuersatz auf die Summe der Nettobeträge (EN 16931, BR-CO-17).
 */
import type { Position } from './typen';

const SKALA = 10000n;

/** "1.234,5" oder "1234.5" -> skalierte Ganzzahl (x 10000) */
export function mengeSkaliert(menge: string): bigint {
  let s = String(menge ?? '').trim().replace(/\s/g, '');
  if (!s) return SKALA;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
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

export function zeileNettoCent(p: Pick<Position, 'menge' | 'einzelpreisCent'>): number {
  return Number(rundeDiv(mengeSkaliert(p.menge) * BigInt(p.einzelpreisCent), SKALA));
}

export interface SteuerGruppe {
  kategorie: 'S' | 'E';
  satz: number;
  basisCent: number;
  steuerCent: number;
}

export interface Summen {
  nettoCent: number;
  ustCent: number;
  bruttoCent: number;
  gruppen: SteuerGruppe[];
}

export function summen(positionen: Position[], kleinunternehmer: boolean): Summen {
  const map = new Map<string, SteuerGruppe>();
  for (const p of positionen) {
    const kategorie = kleinunternehmer ? 'E' : 'S';
    const satz = kleinunternehmer ? 0 : p.ustSatz;
    const key = `${kategorie}${satz}`;
    const g = map.get(key) ?? { kategorie, satz, basisCent: 0, steuerCent: 0 };
    g.basisCent += zeileNettoCent(p);
    map.set(key, g);
  }
  const gruppen = [...map.values()].sort((a, b) => b.satz - a.satz);
  for (const g of gruppen) g.steuerCent = Number(rundeDiv(BigInt(g.basisCent) * BigInt(g.satz), 100n));
  const nettoCent = gruppen.reduce((s, g) => s + g.basisCent, 0);
  const ustCent = gruppen.reduce((s, g) => s + g.steuerCent, 0);
  return { nettoCent, ustCent, bruttoCent: nettoCent + ustCent, gruppen };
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
