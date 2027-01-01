/** Privates Finanzbuch je Person – strikt getrennt von der Firma (fließt nie in EÜR oder Steuer-Export). */
import type { Fixkosten } from './haushalt';

export type PrivatArt = 'einnahme' | 'ausgabe';

export interface PrivatBuchung {
  id: string;
  datum: string;
  betragCent: number; // immer positiv
  text: string;
  kategorie: string;
  notiz?: string;
  /** Rest einer teils beruflichen Ausgabe – verweist auf die Firmenbuchung */
  betriebId?: string;
}

export interface PrivatBuch {
  einnahmen: PrivatBuchung[];
  ausgaben: PrivatBuchung[];
  fixkosten: Fixkosten[];
  /** Anteil am gemeinsamen Zuhause, der monatlich als private Fixkosten zählt */
  zuhause?: { art: 'keiner' | 'haelfte' | 'fest'; betragCent?: number };
}

export const LEERES_BUCH: PrivatBuch = { einnahmen: [], ausgaben: [], fixkosten: [] };

export const EINNAHME_KATEGORIEN: { wert: string; text: string }[] = [
  { wert: 'gehalt', text: 'Gehalt' },
  { wert: 'geschenke', text: 'Geschenke' },
  { wert: 'sonstiges', text: 'Sonstiges' },
];
/** Frühere Einnahme-Arten (nur noch zur Anzeige alter Einträge) */
const ALTE_EINNAHMEN: Record<string, string> = { entnahme: 'Übertrag vom Geschäftskonto', kindergeld: 'Kindergeld / Elterngeld', miete: 'Mieteinnahmen', erstattung: 'Erstattungen', zinsen: 'Zinsen / Dividenden' };

export const AUSGABE_KATEGORIEN: { wert: string; text: string }[] = [
  { wert: 'lebensmittel', text: 'Lebensmittel' },
  { wert: 'haushalt', text: 'Haushalt' },
  { wert: 'kleidung', text: 'Kleidung' },
  { wert: 'freizeit', text: 'Freizeit & Urlaub' },
  { wert: 'auto', text: 'Auto & Mobilität' },
  { wert: 'gesundheit', text: 'Gesundheit & Pflege' },
  { wert: 'geschenke', text: 'Geschenke' },
  { wert: 'technik', text: 'Technik & Handy' },
  { wert: 'sonstiges', text: 'Sonstiges' },
];

export const katText = (art: PrivatArt, k: string) =>
  (art === 'einnahme' ? EINNAHME_KATEGORIEN : AUSGABE_KATEGORIEN).find((x) => x.wert === k)?.text ?? (art === 'einnahme' ? ALTE_EINNAHMEN[k] : undefined) ?? k;

/** Händler/Text aus einem Beleg einer privaten Kategorie zuordnen */
export function privatKategorie(text: string): string | undefined {
  if (/rewe|edeka|aldi|lidl|penny|netto|kaufland|bäckerei|baeckerei|metzgerei|supermarkt/i.test(text)) return 'lebensmittel';
  if (/h&m|zara|c&a|zalando|about\s*you|primark|deichmann|kleidung/i.test(text)) return 'kleidung';
  if (/apotheke|arzt|zahnarzt|optiker|\bdm\b|rossmann|müller/i.test(text)) return 'gesundheit';
  if (/aral|shell|esso|jet\b|tankstelle|werkstatt|atu|deutsche\s*bahn|\bdb\b/i.test(text)) return 'auto';
  if (/mediamarkt|saturn|apple|iphone|handy|smartphone|samsung|cyberport|notebooksbilliger|laptop/i.test(text)) return 'technik';
  if (/kino|restaurant|hotel|booking|airbnb|lufthansa|eurowings|ryanair|eventim/i.test(text)) return 'freizeit';
  return undefined;
}
