/** Aus dem Text eines Belegs (PDF-Text oder Texterkennung) Betrag, Datum, Händler und USt-Satz herauslesen. */
type EuerKategorie = string; // frühere Firmen-Kategorie, nur noch als Vorschlag genutzt

export interface BelegVorschlag {
  beschreibung?: string;
  bruttoCent?: number;
  datum?: string; // JJJJ-MM-TT
  ustSatz?: 0 | 7 | 19;
  kategorie?: EuerKategorie;
  hausArt?: 'einkauf' | 'haus' | 'sonstiges';
}

const BETRAG = /(?<![\d,.])(\d{1,3}(?:[.\s'’]\d{3})+|\d+)[,.](\d{2})(?!\d)/g;

/** „1.234,56“ / „1234.56“ / „1 234,56“ → Cent */
export function centAus(ganz: string, nach: string): number {
  return Number(ganz.replace(/[.\s'’]/g, '')) * 100 + Number(nach);
}

function betraegeIn(zeile: string): number[] {
  const out: number[] = [];
  for (const m of zeile.matchAll(BETRAG)) {
    // Prozentangaben („19,00 %“) und Mengen mit Einheit überspringen
    const danach = zeile.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 3);
    if (/^\s*%/.test(danach)) continue;
    out.push(centAus(m[1], m[2]));
  }
  return out;
}

// Je stärker das Stichwort, desto eher ist es der Endbetrag
const STICHWORTE: [RegExp, number][] = [
  [/zu\s*zahlen|zahlbetrag|rechnungsbetrag|endbetrag|gesamtbetrag|zahlbar|amount\s*due|total\s*due|grand\s*total/i, 5],
  [/gesamt\s*(?:brutto|summe)?|brutto|summe\s*(?:eur|€)?$|total|gesamtsumme|bar\b|ec[- ]?karte|kartenzahlung|girocard|visa|mastercard/i, 3],
  [/summe|betrag/i, 2],
];
const KEIN_ENDBETRAG = /netto|zwischensumme|mwst|ust\.?|umsatzsteuer|steuer|rabatt|rückgeld|rueckgeld|gegeben|trinkgeld|pfand/i;

export function findeBetrag(text: string): number | undefined {
  const zeilen = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  let best: { cent: number; punkte: number } | undefined;
  zeilen.forEach((z, i) => {
    const s = STICHWORTE.find(([re]) => re.test(z));
    if (!s) return;
    if (KEIN_ENDBETRAG.test(z) && s[1] < 5) return;
    // Betrag in derselben Zeile, sonst in der nächsten
    let werte = betraegeIn(z);
    if (!werte.length && zeilen[i + 1]) werte = betraegeIn(zeilen[i + 1]);
    if (!werte.length) return;
    const cent = Math.max(...werte);
    const punkte = s[1] * 1000 + i; // später im Beleg = eher Endsumme
    if (cent > 0 && (!best || punkte > best.punkte || (punkte === best.punkte && cent > best.cent))) best = { cent, punkte };
  });
  if (best) return best.cent;
  const alle = zeilen.flatMap(betraegeIn).filter((c) => c > 0 && c < 100_000_00);
  return alle.length ? Math.max(...alle) : undefined;
}

export function findeDatum(text: string, heute = new Date().toISOString().slice(0, 10)): string | undefined {
  const kandidaten: { iso: string; prio: number }[] = [];
  const zeilen = text.split(/\r?\n/);
  zeilen.forEach((z) => {
    const prio = /rechnungsdatum|belegdatum|datum|date|vom/i.test(z) ? 2 : 1;
    for (const m of z.matchAll(/(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/g)) {
      let j = Number(m[3]); if (j < 100) j += 2000;
      const iso = `${j}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
      kandidaten.push({ iso, prio });
    }
    for (const m of z.matchAll(/(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)/g)) kandidaten.push({ iso: `${m[1]}-${m[2]}-${m[3]}`, prio });
    const MON = ['jan', 'feb', 'mär|mar', 'apr', 'mai|may', 'jun', 'jul', 'aug', 'sep', 'okt|oct', 'nov', 'dez|dec'];
    for (const m of z.matchAll(/(?<!\d)(\d{1,2})\.?\s+([a-zä]{3})[a-zä]*\.?\s+(20\d{2})/gi)) {
      const mi = MON.findIndex((x) => new RegExp(`^(${x})`, 'i').test(m[2]));
      if (mi >= 0) kandidaten.push({ iso: `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`, prio });
    }
  });
  const gueltig = kandidaten.filter(({ iso }) => {
    const d = new Date(iso + 'T12:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso <= heute && iso >= '2000-01-01';
  });
  gueltig.sort((a, b) => b.prio - a.prio);
  return gueltig[0]?.iso;
}

export function findeUst(text: string): 0 | 7 | 19 | undefined {
  const t = text.replace(/\s+/g, ' ');
  const hat = (s: string) => new RegExp(`(?<![\\d,])${s}(?:[,.]0+)?\\s*%`).test(t) || new RegExp(`(?:mwst|ust|umsatzsteuer|vat)[^\\d%]{0,12}${s}(?![\\d])`, 'i').test(t);
  if (hat('19')) return 19;
  if (hat('7')) return 7;
  if (/steuerfrei|ohne\s+(?:mwst|umsatzsteuer)|§\s*19\s*ustg|kleinunternehmer|reverse\s*charge|steuerschuldnerschaft/i.test(t)) return 0;
  return undefined;
}

const HAENDLER: [RegExp, string, EuerKategorie][] = [
  [/amazon/i, 'Amazon', 'waren'],
  [/bauhaus|hornbach|\bobi\b|toom|hagebau|ikea/i, 'Baumarkt', 'waren'],
  [/telekom/i, 'Telekom', 'telefon'], [/vodafone/i, 'Vodafone', 'telefon'], [/\bo2\b|telef[oó]nica/i, 'O2', 'telefon'], [/1\s*&\s*1|ionos/i, '1&1 / IONOS', 'telefon'],
  [/adobe/i, 'Adobe', 'software'], [/microsoft/i, 'Microsoft', 'software'], [/google/i, 'Google', 'software'], [/apple/i, 'Apple', 'software'],
  [/dropbox/i, 'Dropbox', 'software'], [/canva/i, 'Canva', 'software'], [/zoom/i, 'Zoom', 'software'], [/openai|anthropic/i, 'KI-Abo', 'software'],
  [/\baral\b/i, 'Aral', 'fahrzeug'], [/\bshell\b/i, 'Shell', 'fahrzeug'], [/\besso\b/i, 'Esso', 'fahrzeug'], [/\btotal(?:energies)?\b.*tank|tankstelle/i, 'Tankstelle', 'fahrzeug'], [/\bjet\b/i, 'JET', 'fahrzeug'],
  [/deutsche\s*bahn|\bdb\s*fernverkehr|bahn\.de/i, 'Deutsche Bahn', 'reise'], [/lufthansa|eurowings|ryanair|easyjet|condor/i, 'Flug', 'reise'], [/hotel|booking\.com|airbnb/i, 'Hotel', 'reise'],
  [/deutsche\s*post|\bdhl\b|hermes|\bdpd\b|\bgls\b/i, 'Porto / Versand', 'buero'], [/staples|viking|büro|buero/i, 'Bürobedarf', 'buero'],
  [/meta\s*platforms|facebook|instagram|linkedin/i, 'Werbung', 'werbung'],
  [/steuerberat|rechtsanwalt|kanzlei/i, 'Beratung', 'beratung'],
  [/versicherung|allianz|huk|ergo|axa|debeka/i, 'Versicherung', 'versicherung'],
];

/** Händlername: bekannter Name oder die erste „sprechende“ Zeile oben auf dem Beleg */
export function findeHaendler(text: string): { name?: string; kategorie?: EuerKategorie } {
  for (const [re, name, kategorie] of HAENDLER) if (re.test(text)) {
    // Echten Namen aus der Zeile nehmen, wenn kurz genug
    const zeile = text.split(/\r?\n/).map((z) => z.trim()).find((z) => re.test(z) && z.length <= 40);
    return { name: zeile && !/rechnung|invoice|beleg/i.test(zeile) ? zeile.replace(/\s{2,}/g, ' ') : name, kategorie };
  }
  const zeilen = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean).slice(0, 12);
  const name = zeilen.find((z) => z.length >= 3 && z.length <= 40 && /[a-zäöüß]{3}/i.test(z) && (z.match(/\d/g)?.length ?? 0) <= 3
    && !/^(rechnung|invoice|quittung|kassenbon|beleg|kundenbeleg|seite|page|datum|date|tel|fax|www\.|http|e-?mail|ust|steuer|str\.|straße)/i.test(z)
    && !/@/.test(z));
  return { name };
}

export function belegAusText(text: string): BelegVorschlag {
  const h = findeHaendler(text);
  return { beschreibung: h.name, kategorie: h.kategorie, bruttoCent: findeBetrag(text), datum: findeDatum(text), ustSatz: findeUst(text), hausArt: hausArt(text) };
}

/** Für „Zuhause“: Einkauf (Supermarkt, Drogerie), Haus & Garten (Baumarkt, Möbel) oder Sonstiges */
export function hausArt(text: string): 'einkauf' | 'haus' | 'sonstiges' | undefined {
  if (/rewe|edeka|aldi|lidl|penny|netto|kaufland|real\b|globus|norma|tegut|marktkauf|famila|denn'?s|alnatura|bio\s*company|\bdm\b|dm-drogerie|rossmann|müller|budni|metro|supermarkt|bäckerei|baeckerei|metzgerei|getränke|getraenke/i.test(text)) return 'einkauf';
  if (/bauhaus|hornbach|\bobi\b|toom|hagebau|globus\s*baumarkt|ikea|poco|roller|xxxlutz|höffner|dehner|pflanzen|gartencenter|baumarkt|möbel|moebel/i.test(text)) return 'haus';
  return undefined;
}
