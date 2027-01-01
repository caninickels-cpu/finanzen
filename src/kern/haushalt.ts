/** Gemeinsamer Haushalt: Fixkosten, Monatsausgaben, Einkaufsliste. */

export type Intervall = 'monatlich' | 'vierteljaehrlich' | 'halbjaehrlich' | 'jaehrlich';

export const INTERVALLE: { wert: Intervall; text: string; monate: number }[] = [
  { wert: 'monatlich', text: 'monatlich', monate: 1 },
  { wert: 'vierteljaehrlich', text: 'vierteljährlich', monate: 3 },
  { wert: 'halbjaehrlich', text: 'halbjährlich', monate: 6 },
  { wert: 'jaehrlich', text: 'jährlich', monate: 12 },
];

export interface Fixkosten {
  id: string;
  name: string; // z. B. Miete, Strom, Kfz-Versicherung
  betragCent: number;
  intervall: Intervall;
  gruppe: FixGruppe;
  notiz?: string;
}

export type FixGruppe = 'wohnen' | 'versicherung' | 'mobilitaet' | 'vertraege' | 'sonstiges';

export const FIX_GRUPPEN: { wert: FixGruppe; text: string }[] = [
  { wert: 'wohnen', text: 'Wohnen & Haus' },
  { wert: 'versicherung', text: 'Versicherungen' },
  { wert: 'mobilitaet', text: 'Auto & Mobilität' },
  { wert: 'vertraege', text: 'Verträge & Abos' },
  { wert: 'sonstiges', text: 'Sonstiges' },
];

export type AusgabeArt = 'einkauf' | 'haus' | 'sonstiges';

export const AUSGABE_ARTEN: { wert: AusgabeArt; text: string }[] = [
  { wert: 'einkauf', text: 'Einkäufe' },
  { wert: 'haus', text: 'Haus & Garten' },
  { wert: 'sonstiges', text: 'Sonstiges' },
];

export interface HaushaltAusgabe {
  id: string;
  datum: string;
  betragCent: number; // immer positiv
  wofuer: string;
  art: AusgabeArt;
  wer?: string;
  notiz?: string;
  /** Kategorie aus dem Schnell-Eintragen (einkauf, tanken, haushalt, freizeit, sonstiges) */
  kategorie?: string;
  /** Aufteilung: wer welchen Anteil zahlt (Person-ID → Cent). Fehlt sie, gilt halb/halb. */
  anteile?: Record<string, number>;
}

export const GELD_KATEGORIEN = [
  { wert: 'einkauf', text: 'Einkauf' },
  { wert: 'tanken', text: 'Tanken' },
  { wert: 'haushalt', text: 'Haushalt' },
  { wert: 'freizeit', text: 'Freizeit' },
  { wert: 'sonstiges', text: 'Sonstiges' },
];

/** Anteile einer gemeinsamen Ausgabe; ohne Angabe halb/halb (Rest-Cent an die erste Person) */
export function anteileVon(a: { betragCent: number; anteile?: Record<string, number> }, personen: string[]): Record<string, number> {
  if (a.anteile && Object.keys(a.anteile).length) return a.anteile;
  if (!personen.length) return {};
  const je = Math.floor(a.betragCent / personen.length);
  const r: Record<string, number> = {};
  personen.forEach((p, i) => { r[p] = je + (i === 0 ? a.betragCent - je * personen.length : 0); });
  return r;
}

/** Monatlicher Beitrag einer Person aufs gemeinsame Konto (id = Firma der Person) */
export interface Beitrag { id: string; name: string; betragCent: number }

export interface EinkaufEintrag {
  id: string;
  text: string;
  erledigt: boolean;
  von?: string;
  zeit: string;
}

/** Monatlicher Anteil einer Fixkosten-Position (z. B. Jahresbeitrag / 12). */
export function proMonat(f: Fixkosten): number {
  const m = INTERVALLE.find((i) => i.wert === f.intervall)?.monate ?? 1;
  return Math.round(f.betragCent / m);
}

export function monatsName(ym: string): string {
  const [j, m] = ym.split('-').map(Number);
  return new Date(j, m - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}

export function monatVerschieben(ym: string, d: number): string {
  const [j, m] = ym.split('-').map(Number);
  const x = new Date(j, m - 1 + d, 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
}
