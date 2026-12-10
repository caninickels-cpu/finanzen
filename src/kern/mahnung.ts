/** Zahlungserinnerung und Mahnstufen (angelehnt an das Mahnwesen gängiger Bürosoftware). */
import type { Firma, Kunde } from './typen';
import type { Brief } from './pdf';
import { euro } from './betraege';
import { fuelle } from './texte';

export interface Mahnung {
  stufe: number; // 0 = Zahlungserinnerung, 1–3 = Mahnungen
  datum: string;
  frist: string;
  gebuehrCent: number;
  pfad: string; // ohne Endung
}

export const MAHNSTUFEN = ['Zahlungserinnerung', '1. Mahnung', '2. Mahnung', 'Letzte Mahnung'];

export const MAHN_TEXTE = [
  'Sehr geehrte Damen und Herren,\n\nsicher ist es Ihrer Aufmerksamkeit entgangen: Für die unten aufgeführte Rechnung konnten wir bisher keinen Zahlungseingang feststellen. Wir bitten Sie, den offenen Betrag bis zum {frist} auf das unten genannte Konto zu überweisen.\n\nSollten Sie die Zahlung inzwischen veranlasst haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.',
  'Sehr geehrte Damen und Herren,\n\nleider konnten wir trotz unserer Zahlungserinnerung bisher keinen Zahlungseingang für die unten aufgeführte Rechnung feststellen. Bitte überweisen Sie den offenen Betrag bis spätestens {frist} auf das unten genannte Konto.',
  'Sehr geehrte Damen und Herren,\n\ntrotz unserer bisherigen Schreiben ist die unten aufgeführte Rechnung weiterhin offen. Wir fordern Sie hiermit dringend auf, den offenen Betrag bis zum {frist} zu begleichen.',
  'Sehr geehrte Damen und Herren,\n\ndie unten aufgeführte Rechnung ist trotz mehrfacher Mahnung weiterhin unbezahlt. Dies ist unsere letzte Mahnung. Geht der offene Betrag nicht bis zum {frist} bei uns ein, werden wir die Forderung ohne weitere Ankündigung an ein Inkassounternehmen übergeben bzw. gerichtlich geltend machen.',
];
export const MAHN_SCHLUSS = 'Mit freundlichen Grüßen\n{inhaber}';
/** Standard-Mahngebühren je Stufe (Cent). Erlaubt sind nur tatsächliche Kosten – im Zweifel niedrig halten. */
export const MAHN_GEBUEHREN = [0, 0, 250, 500];
export const MAHN_FRIST_TAGE = 7;

export function mahnEinstellungen(firma: Firma) {
  const m = firma.mahnwesen ?? {};
  return {
    texte: MAHN_TEXTE.map((t, i) => m.texte?.[i] ?? t),
    schluss: m.schluss ?? MAHN_SCHLUSS,
    gebuehrenCent: MAHN_GEBUEHREN.map((g, i) => m.gebuehrenCent?.[i] ?? g),
    fristTage: m.fristTage ?? MAHN_FRIST_TAGE,
    ueberfaelligNachTagen: firma.zahlungszielTage ?? 14,
  };
}

export interface OffenePosten {
  nummer: string;
  datum: string;
  bruttoCent: number;
  mahnungen?: Mahnung[];
}

/** Nächste sinnvolle Mahnstufe – oder undefined, wenn (noch) keine fällig ist. */
export function naechsteStufe(e: OffenePosten & { faelligAm?: string }, heute: string): number | undefined {
  const m = e.mahnungen ?? [];
  if (!m.length) return e.faelligAm && e.faelligAm < heute ? 0 : undefined;
  const letzte = m[m.length - 1];
  if (letzte.stufe >= 3) return undefined;
  return letzte.frist < heute ? letzte.stufe + 1 : undefined;
}

const de = (iso: string) => iso.split('-').reverse().join('.');

export function mahnBrief(a: {
  stufe: number; e: OffenePosten; firma: Firma; kunde?: Kunde; datum: string; frist: string; gebuehrCent: number; text: string; schluss: string;
}): { brief: Brief; offenCent: number } {
  const frueher = (a.e.mahnungen ?? []).reduce((s, m) => s + m.gebuehrCent, 0);
  const offenCent = a.e.bruttoCent + frueher + a.gebuehrCent;
  const zeilen: [string, string][] = [[`Rechnung ${a.e.nummer} vom ${de(a.e.datum)}`, euro(a.e.bruttoCent)]];
  for (const m of a.e.mahnungen ?? []) if (m.gebuehrCent) zeilen.push([`Mahngebühr ${MAHNSTUFEN[m.stufe]} vom ${de(m.datum)}`, euro(m.gebuehrCent)]);
  if (a.gebuehrCent) zeilen.push([`Mahngebühr ${MAHNSTUFEN[a.stufe]}`, euro(a.gebuehrCent)]);
  const r = { id: '', art: 'rechnung' as const, status: 'ausgestellt' as const, datum: a.e.datum, nummer: a.e.nummer, kundeId: '', positionen: [] };
  const ersetze = (t: string) => fuelle(t, { r, firma: a.firma, kunde: a.kunde, bruttoCent: offenCent })
    .replace(/\{frist\}/g, de(a.frist)).replace(/\{offen\}/g, euro(offenCent)).replace(/\{gebuehr\}/g, euro(a.gebuehrCent))
    .replace(/\{rechnungsdatum\}/g, de(a.e.datum));
  return {
    offenCent,
    brief: {
      titel: `${MAHNSTUFEN[a.stufe]} zu Rechnung ${a.e.nummer}`,
      info: [['Datum', de(a.datum)], ['Rechnungsnr.', a.e.nummer], ['Rechnungsdatum', de(a.e.datum)], ['Zahlbar bis', de(a.frist)]],
      vorText: ersetze(a.text),
      zeilen,
      summe: ['Offener Betrag', euro(offenCent)],
      nachText: ersetze(a.schluss),
    },
  };
}
