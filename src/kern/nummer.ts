/**
 * Rechnungsnummern nach § 14 Abs. 4 Nr. 4 UStG: fortlaufend und einmalig.
 * Enthält das Format ein Jahr, beginnt die Zählung jedes Jahr wieder bei 1 –
 * die Nummer bleibt durch das Jahr trotzdem einmalig (zulässig, BMF-Schreiben).
 */
import type { Firma } from './typen';

export const STANDARD_FORMAT = '{KZ}-{JJJJ}-{NR}';

export const NUMMER_FORMATE: { wert: string; titel: string }[] = [
  { wert: '{KZ}-{JJJJ}-{NR}', titel: 'Kürzel – Jahr – Nummer' },
  { wert: '{KZ}-{JJ}-{NR}', titel: 'Kürzel – kurzes Jahr – Nummer' },
  { wert: '{KZ}{JJ}{NR}', titel: 'Alles zusammen, kurzes Jahr' },
  { wert: '{JJJJ}-{NR}', titel: 'Jahr – Nummer (ohne Kürzel)' },
  { wert: '{KZ}-{NR}', titel: 'Durchgehend, ohne Jahr' },
];

export function format(f: Pick<Firma, 'nummernFormat'>): string {
  const x = f.nummernFormat?.trim();
  return x && x.includes('{NR}') ? x : STANDARD_FORMAT;
}

export function mitJahr(fmt: string): boolean {
  return /\{JJ(JJ)?\}/.test(fmt);
}

/** Schlüssel des Nummernkreises: das Jahr – oder "gesamt", wenn das Format kein Jahr enthält */
export function kreis(f: Pick<Firma, 'nummernFormat'>, datum: string): string {
  return mitJahr(format(f)) ? datum.slice(0, 4) : 'gesamt';
}

export function rechnungsnummer(f: Pick<Firma, 'nummernFormat' | 'praefix' | 'nummerStellen'>, datum: string, lfd: number): string {
  const jahr = datum.slice(0, 4);
  const stellen = Math.min(Math.max(f.nummerStellen ?? 4, 1), 8);
  return format(f)
    .replace(/\{KZ\}/g, (f.praefix ?? '').trim())
    .replace(/\{JJJJ\}/g, jahr)
    .replace(/\{JJ\}/g, jahr.slice(2))
    .replace(/\{MM\}/g, datum.slice(5, 7))
    .replace(/\{NR\}/g, String(lfd).padStart(stellen, '0'))
    .replace(/^[-_/.\s]+|[-_/.\s]+$/g, '')
    .replace(/([-_/.])\1+/g, '$1');
}

/** Nächste laufende Nummer: nach der zuletzt vergebenen, frühestens ab der eingestellten Startnummer. */
export function naechsteLfd(f: Pick<Firma, 'nummernFormat' | 'startNummern'>, nummernkreis: Record<string, number>, datum: string): number {
  const k = kreis(f, datum);
  const bisher = nummernkreis[k] ?? 0;
  const start = f.startNummern?.[k] ?? 1;
  return Math.max(bisher + 1, start);
}

export function pruefeFormat(fmt: string): string | undefined {
  if (!fmt.includes('{NR}')) return 'Das Format braucht den Platzhalter {NR} für die laufende Nummer.';
  if (/[^A-Za-z0-9{}\-_/.]/.test(fmt.replace(/\{(KZ|JJJJ|JJ|MM|NR)\}/g, ''))) return 'Erlaubt sind Buchstaben, Ziffern und - _ / . als Trenner.';
  if (/\{MM\}/.test(fmt) && !mitJahr(fmt)) return '{MM} (Monat) geht nur zusammen mit dem Jahr.';
  return undefined;
}
