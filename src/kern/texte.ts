/** Textbausteine für Rechnungen: Vorschläge, Standardtexte der Firma und Platzhalter. */
import type { Firma, Kunde, Rechnung } from './typen';
import { euro } from './betraege';

export type TextArt = 'einleitung' | 'zahlung' | 'schluss';

export const TEXT_TITEL: Record<TextArt, string> = {
  einleitung: 'Text über den Positionen',
  zahlung: 'Zahlungshinweis',
  schluss: 'Schlusstext',
};

export const VORSCHLAEGE: Record<TextArt, string[]> = {
  einleitung: [
    'Vielen Dank für Ihren Auftrag. Wir berechnen Ihnen folgende Leistungen:',
    'Sehr geehrte Damen und Herren,\nvielen Dank für Ihr Vertrauen. Hiermit stellen wir Ihnen folgende Leistungen in Rechnung:',
    'Hallo {kunde},\nvielen Dank für die schöne Zusammenarbeit! Für unsere Leistungen berechnen wir:',
    'Gemäß unserem Angebot berechnen wir Ihnen folgende Leistungen:',
    'Für die im Leistungszeitraum erbrachten Leistungen berechnen wir Ihnen:',
  ],
  zahlung: [
    'Bitte überweisen Sie den Betrag von {betrag} bis zum {faellig} unter Angabe der Rechnungsnummer {nummer} auf das unten genannte Konto.',
    'Zahlbar innerhalb von {zahlungsziel} Tagen ohne Abzug bis zum {faellig}.',
    'Der Rechnungsbetrag ist sofort fällig. Bitte überweisen Sie {betrag} unter Angabe der Rechnungsnummer {nummer}.',
    'Der Rechnungsbetrag wurde bereits dankend erhalten.',
  ],
  schluss: [
    'Vielen Dank für Ihren Auftrag! Wir freuen uns auf die weitere Zusammenarbeit.',
    'Bei Fragen zu dieser Rechnung sind wir gern für Sie da.',
    'Mit freundlichen Grüßen\n{inhaber}',
    'Vielen Dank für Ihr Vertrauen.\n\nMit freundlichen Grüßen\n{inhaber}',
  ],
};

export const PLATZHALTER: [string, string][] = [
  ['{kunde}', 'Name des Kunden'],
  ['{betrag}', 'Gesamtbetrag'],
  ['{faellig}', 'Fälligkeitsdatum'],
  ['{nummer}', 'Rechnungsnummer'],
  ['{datum}', 'Rechnungsdatum'],
  ['{zahlungsziel}', 'Zahlungsziel in Tagen'],
  ['{inhaber}', 'Inhaber/in'],
  ['{firma}', 'Firmenname'],
];

/** Standardtext der Firma (oder der erste Vorschlag) */
export function standardText(firma: Firma, art: TextArt): string {
  const eigen = firma.texte?.[art];
  if (eigen !== undefined) return eigen;
  if (art === 'schluss') return firma.fusstext ?? '';
  if (art === 'zahlung') return VORSCHLAEGE.zahlung[0];
  return VORSCHLAEGE.einleitung[0];
}

const de = (iso?: string) => (iso ? iso.split('-').reverse().join('.') : '');

export function fuelle(text: string, w: { r: Rechnung; firma: Firma; kunde?: Kunde; bruttoCent: number }): string {
  const tage = w.r.faelligAm && w.r.datum ? Math.round((Date.parse(w.r.faelligAm) - Date.parse(w.r.datum)) / 86400000) : w.firma.zahlungszielTage;
  const werte: Record<string, string> = {
    '{kunde}': w.kunde?.name ?? '',
    '{betrag}': euro(w.bruttoCent),
    '{faellig}': de(w.r.faelligAm),
    '{nummer}': w.r.nummer ?? '',
    '{datum}': de(w.r.datum),
    '{zahlungsziel}': String(tage ?? ''),
    '{inhaber}': w.firma.inhaber || w.firma.name,
    '{firma}': w.firma.name,
  };
  return text.replace(/\{(kunde|betrag|faellig|nummer|datum|zahlungsziel|inhaber|firma)\}/g, (m) => werte[m] ?? m);
}
