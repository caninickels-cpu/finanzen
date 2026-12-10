/** Haushaltsbuch: Kategorien, automatische Zuordnung, Budgets. */
import type { Umsatz } from './bank';

export interface Kategorie {
  id: string;
  name: string;
  symbol: string; // Emoji
  farbe: string; // Pastellton
  budgetCent?: number; // monatlich
  einnahme?: boolean;
  regeln: string[]; // Stichwörter (Groß/Klein egal), die automatisch zuordnen
}

export interface Buchung {
  id: string;
  datum: string;
  betragCent: number; // - Ausgabe, + Einnahme
  name: string;
  zweck: string;
  kategorie?: string; // Kategorie-ID
  notiz?: string;
  quelle: 'konto' | 'manuell';
  konto?: string;
  wer?: string; // wer hat es eingetragen / bezahlt
  iban?: string;
}

export interface EinkaufEintrag {
  id: string;
  text: string;
  erledigt: boolean;
  von?: string;
  zeit: string;
}

export const STANDARD_KATEGORIEN: Kategorie[] = [
  { id: 'lebensmittel', name: 'Lebensmittel', symbol: '🛒', farbe: '#f3d9c9', regeln: ['rewe', 'edeka', 'aldi', 'lidl', 'netto', 'kaufland', 'penny', 'real ', 'globus', 'tegut', 'norma', 'bäcker', 'baecker', 'metzger', 'hellofresh', 'flink', 'getir'] },
  { id: 'drogerie', name: 'Drogerie & Haushalt', symbol: '🧴', farbe: '#e7dcef', regeln: ['dm-drogerie', 'dm drogerie', 'dm fil', 'rossmann', 'müller drog', 'ikea', 'action', 'tedi', 'woolworth'] },
  { id: 'wohnen', name: 'Wohnen & Nebenkosten', symbol: '🏠', farbe: '#dfe9dc', regeln: ['miete', 'hausgeld', 'stadtwerke', 'strom', 'gas', 'wasser', 'vattenfall', 'e.on', 'eon ', 'enbw', 'rundfunk', 'grundsteuer', 'müllabfuhr', 'abfall'] },
  { id: 'auto', name: 'Auto & Mobilität', symbol: '🚗', farbe: '#dbe5ec', regeln: ['aral', 'shell', 'esso', 'jet ', 'total', 'tankstelle', 'agip', 'kfz', 'deutsche bahn', 'db vertrieb', 'bvg', 'mvg', 'parken', 'werkstatt', 'adac', 'deutschlandticket'] },
  { id: 'versicherung', name: 'Versicherungen', symbol: '🛡️', farbe: '#ece3d3', regeln: ['versicherung', 'allianz', 'huk', 'ergo', 'axa', 'debeka', 'devk', 'generali', 'r+v', 'signal iduna'] },
  { id: 'telefon', name: 'Telefon & Internet', symbol: '📱', farbe: '#e3e6f1', regeln: ['telekom', 'vodafone', 'o2 ', 'telefonica', '1&1', 'congstar', 'freenet'] },
  { id: 'abos', name: 'Abos & Streaming', symbol: '📺', farbe: '#f1dfe6', regeln: ['netflix', 'spotify', 'disney', 'amazon prime', 'apple.com/bill', 'youtube', 'dazn', 'sky ', 'audible', 'icloud'] },
  { id: 'gesundheit', name: 'Gesundheit', symbol: '💊', farbe: '#dcece8', regeln: ['apotheke', 'arzt', 'zahnarzt', 'praxis', 'physio', 'optiker', 'fielmann', 'krankenkasse'] },
  { id: 'freizeit', name: 'Freizeit & Essen gehen', symbol: '🍽️', farbe: '#f4e4cf', regeln: ['restaurant', 'lieferando', 'wolt', 'café', 'cafe', 'kino', 'fitness', 'urban sports', 'mcdonald', 'burger king', 'starbucks'] },
  { id: 'shopping', name: 'Shopping & Kleidung', symbol: '🛍️', farbe: '#efdcd5', regeln: ['amazon', 'zalando', 'h&m', 'zara', 'otto ', 'about you', 'decathlon', 'mediamarkt', 'saturn', 'paypal'] },
  { id: 'kinder', name: 'Kinder', symbol: '🧸', farbe: '#f6e8d8', regeln: ['kita', 'kindergarten', 'schule', 'mytoys', 'smyths'] },
  { id: 'sparen', name: 'Sparen & Anlage', symbol: '🐷', farbe: '#e1ead9', regeln: ['sparplan', 'depot', 'trade republic', 'scalable', 'comdirect depot', 'tagesgeld'] },
  { id: 'sonstiges', name: 'Sonstiges', symbol: '📦', farbe: '#ece6df', regeln: [] },
  { id: 'einnahmen', name: 'Einnahmen', symbol: '💶', farbe: '#dcebd6', einnahme: true, regeln: ['gehalt', 'lohn', 'bezüge', 'kindergeld', 'elterngeld', 'erstattung', 'rente'] },
];

/** Kategorie anhand der Stichwörter finden – längstes passendes Stichwort gewinnt. */
export function kategorisiere(b: Pick<Buchung, 'name' | 'zweck' | 'betragCent'>, kategorien: Kategorie[]): string | undefined {
  const text = ` ${b.name} ${b.zweck} `.toLowerCase();
  let best: { id: string; laenge: number } | undefined;
  for (const k of kategorien) {
    if (!!k.einnahme !== b.betragCent > 0 && k.regeln.length) {
      // Einnahme-Kategorien nur für Gutschriften, Ausgabe-Kategorien nur für Abbuchungen
      continue;
    }
    for (const r of k.regeln) {
      const s = r.toLowerCase();
      if (s && text.includes(s) && (!best || s.length > best.laenge)) best = { id: k.id, laenge: s.length };
    }
  }
  return best?.id;
}

export function ausUmsatz(u: Umsatz, kategorien: Kategorie[]): Buchung {
  const b: Buchung = { id: u.id, datum: u.datum, betragCent: u.betragCent, name: u.name, zweck: u.zweck, quelle: 'konto', konto: u.konto, iban: u.iban };
  b.kategorie = kategorisiere(b, kategorien);
  return b;
}

/** Stichwort für "immer so zuordnen" aus einer Buchung ableiten (Name des Händlers). */
export function stichwortVorschlag(b: Buchung): string {
  const quelle = (b.name || b.zweck).toLowerCase();
  return quelle.replace(/[^a-zäöüß0-9&.+ -]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^\d+$/.test(w)).slice(0, 2).join(' ');
}

export function monatsName(ym: string): string {
  const [j, m] = ym.split('-').map(Number);
  return new Date(j, m - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}
