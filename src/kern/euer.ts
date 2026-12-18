/**
 * Einnahmenüberschussrechnung (§ 4 Abs. 3 EStG) – Zufluss-/Abflussprinzip.
 * Gegliedert in Anlehnung an die Anlage EÜR. Ersetzt keine steuerliche Beratung.
 */
import type { IndexEintrag } from '../speicher/daten';

export type EuerKategorie =
  | 'waren' | 'fremd' | 'raum' | 'bewirtung' | 'geschenke' | 'telefon' | 'buero' | 'software' | 'fahrzeug' | 'kfz_leasing' | 'kfz_steuer' | 'reise' | 'werbung'
  | 'fortbildung' | 'versicherung' | 'gwg' | 'bank' | 'beratung' | 'sonstige' | 'ust_zahlung'
  | 'einnahme_sonstige' | 'ust_erstattung';

/**
 * Kategorien mit der Bezeichnung des Feldes in der Anlage EÜR (so fragt auch WISO Steuer).
 * Bewusst ohne Zeilennummern: die verschieben sich von Jahr zu Jahr, die Bezeichnungen bleiben.
 */
export const EUER_KATEGORIEN: { wert: EuerKategorie; text: string; anlage: string; einnahme?: boolean; ohneUst?: boolean }[] = [
  { wert: 'waren', text: 'Waren, Material, Rohstoffe', anlage: 'Waren, Rohstoffe und Hilfsstoffe einschließlich der Nebenkosten' },
  { wert: 'fremd', text: 'Fremdleistungen', anlage: 'Bezogene Fremdleistungen' },
  { wert: 'raum', text: 'Miete & Raumkosten', anlage: 'Miete/Pacht für Geschäftsräume und betrieblich genutzte Grundstücke' },
  { wert: 'telefon', text: 'Telefon & Internet', anlage: 'Aufwendungen für Telekommunikation' },
  { wert: 'buero', text: 'Büromaterial & Porto', anlage: 'Arbeitsmittel' },
  { wert: 'software', text: 'Software & Lizenzen', anlage: 'Laufende EDV-Kosten' },
  { wert: 'kfz_leasing', text: 'Kfz: Leasingrate', anlage: 'Kfz-Kosten: Leasingkosten' },
  { wert: 'kfz_steuer', text: 'Kfz: Steuer, Versicherung, Maut', anlage: 'Kfz-Kosten: Steuern, Versicherungen und Maut', ohneUst: true },
  { wert: 'fahrzeug', text: 'Kfz: Sprit, Werkstatt, Wartung', anlage: 'Kfz-Kosten: Sonstige tatsächliche Fahrtkosten' },
  { wert: 'reise', text: 'Reisekosten', anlage: 'Übernachtungs- und Reisenebenkosten bei Geschäftsreisen' },
  { wert: 'werbung', text: 'Werbung & Marketing', anlage: 'Werbekosten' },
  { wert: 'bewirtung', text: 'Bewirtung (70 % abziehbar)', anlage: 'Bewirtungsaufwendungen' },
  { wert: 'geschenke', text: 'Geschenke an Geschäftspartner (bis 50 € netto/Person/Jahr)', anlage: 'Geschenke' },
  { wert: 'fortbildung', text: 'Fortbildung & Fachliteratur', anlage: 'Fortbildungskosten' },
  { wert: 'versicherung', text: 'Versicherungen & Beiträge', anlage: 'Beiträge, Gebühren, Abgaben und Versicherungen', ohneUst: true },
  { wert: 'gwg', text: 'Geringwertige Wirtschaftsgüter (bis 800 € netto)', anlage: 'Aufwendungen für geringwertige Wirtschaftsgüter' },
  { wert: 'bank', text: 'Bank- & Kontoführungsgebühren', anlage: 'Übrige unbeschränkt abziehbare Betriebsausgaben', ohneUst: true },
  { wert: 'beratung', text: 'Rechts- & Steuerberatung', anlage: 'Rechts- und Steuerberatung, Buchführung' },
  { wert: 'sonstige', text: 'Sonstige Betriebsausgaben', anlage: 'Übrige unbeschränkt abziehbare Betriebsausgaben' },
  { wert: 'ust_zahlung', text: 'An das Finanzamt gezahlte Umsatzsteuer', anlage: 'An das Finanzamt gezahlte und ggf. verrechnete Umsatzsteuer', ohneUst: true },
  { wert: 'einnahme_sonstige', text: 'Sonstige Betriebseinnahmen', anlage: 'Betriebseinnahmen', einnahme: true },
  { wert: 'ust_erstattung', text: 'Vom Finanzamt erstattete Umsatzsteuer', anlage: 'Vom Finanzamt erstattete und ggf. verrechnete Umsatzsteuer', einnahme: true, ohneUst: true },
];

export interface Betriebsbuchung {
  id: string;
  datum: string; // Tag der Zahlung (Abfluss/Zufluss)
  beschreibung: string;
  kategorie: EuerKategorie;
  bruttoCent: number; // positiv
  ustSatz: 0 | 7 | 19;
  beleg?: string; // Pfad im Daten-Repository
  belegName?: string;
  quelle?: string; // z. B. "Eingang: RE-123 von X"
  /** Korrekturbuchung (Storno) zu einer festgeschriebenen Buchung: negativer Betrag, verweist auf das Original */
  korrekturZu?: string;
  /** Diese Buchung wurde durch eine Korrekturbuchung aufgehoben */
  korrigiertDurch?: string;
  /** Vorlage für eine monatlich wiederkehrende Ausgabe (z. B. Leasingrate): ab `datum` jeden Monat am selben Tag, bis einschließlich Monat `bis` */
  monatlich?: { bis?: string; ohne?: string[] };
  /** Automatisch aus dieser Vorlage erzeugt (id der Vorlage) */
  aus?: string;
}

/**
 * Festschreibung (GoBD Rz. 107 ff.): Buchungen eines Monats werden am 11. des Folgemonats festgeschrieben
 * (spätestens zum Termin der Umsatzsteuer-Voranmeldung). Danach ändern oder löschen nicht mehr möglich –
 * nur noch eine Korrekturbuchung, die das Original sichtbar aufhebt.
 */
export function festgeschrieben(datum: string, heute: string): boolean {
  const [j, m] = datum.slice(0, 7).split('-').map(Number);
  const frist = new Date(Date.UTC(j, m, 11)); // 11. des Folgemonats (Monat ist 0-basiert → m = Folgemonat)
  return heute >= frist.toISOString().slice(0, 10);
}

export function nettoUndSteuer(b: Pick<Betriebsbuchung, 'bruttoCent' | 'ustSatz'>, kleinunternehmer: boolean): { netto: number; steuer: number } {
  if (kleinunternehmer || !b.ustSatz) return { netto: b.bruttoCent, steuer: 0 };
  const netto = Math.round((b.bruttoCent * 100) / (100 + b.ustSatz));
  return { netto, steuer: b.bruttoCent - netto };
}

export interface EuerAuswertung {
  jahr: string;
  kleinunternehmer: boolean;
  umsatzNetto: number; // Zeile: Betriebseinnahmen (netto bzw. brutto bei KU)
  umsatzsteuer: number; // vereinnahmte USt
  sonstigeEinnahmen: number;
  ustErstattung: number;
  einnahmenGesamt: number;
  ausgaben: { kategorie: EuerKategorie; text: string; netto: number }[];
  /** Zeilen wie in der Anlage EÜR / WISO Steuer (Bezeichnung → Betrag) */
  anlageEinnahmen: { anlage: string; betrag: number }[];
  anlageAusgaben: { anlage: string; betrag: number; hinweis?: string }[];
  vorsteuer: number;
  ustZahlungen: number;
  ausgabenGesamt: number;
  ergebnis: number;
  /** nicht abziehbarer Teil der Bewirtung (30 %) – zur Info */
  nichtAbziehbar: number;
  rechnungen: { nummer: string; datum: string; kunde: string; netto: number; ust: number }[];
}

/** Rechnungen zählen im Jahr des Zahlungseingangs (bezahltAm). */
/** Zeitraum: Jahr ("2026") oder von–bis (ISO, jeweils einschließlich) */
export type EuerZeitraum = string | { von: string; bis: string };
const drin = (d: string | undefined, z: EuerZeitraum) => !!d && (typeof z === 'string' ? d.startsWith(z) : d >= z.von && d <= z.bis);

export function auswertung(zeitraum: EuerZeitraum, rechnungen: IndexEintrag[], buchungen: Betriebsbuchung[], kleinunternehmer: boolean): EuerAuswertung {
  const jahr = typeof zeitraum === 'string' ? zeitraum : `${zeitraum.von} – ${zeitraum.bis}`;
  // Zufluss: bezahlte Rechnungen. Wurde eine bezahlte Rechnung storniert und das Geld erstattet,
  // mindert die Stornorechnung (negative Beträge) die Einnahmen im Jahr der Erstattung.
  const bezahlt = rechnungen.filter((r) => (r.art === 'rechnung' || r.art === 'storno') && drin(r.bezahltAm, zeitraum));
  const liste = bezahlt.map((r) => ({ nummer: r.nummer, datum: r.bezahltAm!, kunde: r.kundeName, netto: r.nettoCent, ust: r.bruttoCent - r.nettoCent }));
  const umsatzNetto = liste.reduce((s, r) => s + r.netto, 0);
  const umsatzsteuer = liste.reduce((s, r) => s + r.ust, 0);
  const imJahr = buchungen.filter((b) => drin(b.datum, zeitraum));
  let sonstigeEinnahmen = 0, sonstigeUst = 0, sonstigePflichtig = 0, ustErstattung = 0, vorsteuer = 0, ustZahlungen = 0, nichtAbziehbar = 0;
  const proKat = new Map<EuerKategorie, number>();
  const proAnlage = new Map<string, number>();
  const anlageAdd = (k: string, c: number) => proAnlage.set(k, (proAnlage.get(k) ?? 0) + c);
  for (const b of imJahr) {
    const { netto, steuer } = nettoUndSteuer(b, kleinunternehmer);
    if (b.kategorie === 'einnahme_sonstige') { sonstigeEinnahmen += netto; sonstigeUst += steuer; if (steuer) sonstigePflichtig += netto; continue; }
    if (b.kategorie === 'ust_erstattung') { ustErstattung += b.bruttoCent; continue; }
    if (b.kategorie === 'ust_zahlung') { ustZahlungen += b.bruttoCent; continue; }
    // Bewirtung: nur 70 % der Nettokosten sind Betriebsausgabe (§ 4 Abs. 5 Nr. 2 EStG), die Vorsteuer voll
    const abziehbar = b.kategorie === 'bewirtung' ? Math.round(netto * 0.7) : netto;
    if (b.kategorie === 'bewirtung') nichtAbziehbar += netto - abziehbar;
    proKat.set(b.kategorie, (proKat.get(b.kategorie) ?? 0) + abziehbar);
    if (b.kategorie === 'bewirtung') { anlageAdd('Bewirtungsaufwendungen – abziehbar (70 %)', abziehbar); anlageAdd('Bewirtungsaufwendungen – nicht abziehbar (30 %)', netto - abziehbar); }
    else anlageAdd(EUER_KATEGORIEN.find((k) => k.wert === b.kategorie)!.anlage, abziehbar);
    vorsteuer += steuer;
  }
  const ausgaben = EUER_KATEGORIEN.filter((k) => proKat.has(k.wert)).map((k) => ({ kategorie: k.wert, text: k.text, netto: proKat.get(k.wert)! }));
  const ust = umsatzsteuer + sonstigeUst;
  const einnahmenGesamt = umsatzNetto + ust + sonstigeEinnahmen + ustErstattung;
  const ausgabenGesamt = ausgaben.reduce((s, a) => s + a.netto, 0) + vorsteuer + ustZahlungen;
  // Anlage EÜR: Einnahmen
  const anlageEinnahmen: { anlage: string; betrag: number }[] = [];
  const ein = (anlage: string, betrag: number) => { if (betrag) anlageEinnahmen.push({ anlage, betrag }); };
  if (kleinunternehmer) ein('Betriebseinnahmen als umsatzsteuerlicher Kleinunternehmer', umsatzNetto + sonstigeEinnahmen);
  else {
    ein('Umsatzsteuerpflichtige Betriebseinnahmen', umsatzNetto + sonstigePflichtig);
    ein('Umsatzsteuerfreie, nicht umsatzsteuerbare Betriebseinnahmen', sonstigeEinnahmen - sonstigePflichtig);
    ein('Vereinnahmte Umsatzsteuer', ust);
  }
  ein('Vom Finanzamt erstattete und ggf. verrechnete Umsatzsteuer', ustErstattung);
  // Anlage EÜR: Ausgaben in der Reihenfolge des Vordrucks
  const reihenfolge = [...new Set(EUER_KATEGORIEN.filter((k) => !k.einnahme).flatMap((k) => k.wert === 'bewirtung' ? ['Bewirtungsaufwendungen – abziehbar (70 %)', 'Bewirtungsaufwendungen – nicht abziehbar (30 %)'] : [k.anlage]))];
  const anlageAusgaben: { anlage: string; betrag: number; hinweis?: string }[] = reihenfolge.filter((k) => proAnlage.get(k)).map((anlage) => ({
    anlage, betrag: proAnlage.get(anlage)!,
    hinweis: anlage.endsWith('nicht abziehbar (30 %)') ? 'in WISO als nicht abziehbar eintragen – zählt nicht als Ausgabe' : undefined,
  }));
  if (!kleinunternehmer && vorsteuer) anlageAusgaben.push({ anlage: 'Gezahlte und nach § 15 UStG abziehbare Vorsteuerbeträge', betrag: vorsteuer });
  if (ustZahlungen) anlageAusgaben.push({ anlage: 'An das Finanzamt gezahlte und ggf. verrechnete Umsatzsteuer', betrag: ustZahlungen });
  return {
    jahr, kleinunternehmer, umsatzNetto, umsatzsteuer: ust, sonstigeEinnahmen, ustErstattung, einnahmenGesamt,
    ausgaben, anlageEinnahmen, anlageAusgaben, vorsteuer, ustZahlungen, ausgabenGesamt, ergebnis: einnahmenGesamt - ausgabenGesamt, nichtAbziehbar, rechnungen: liste,
  };
}

/** Hinweise zu einer Buchung, bevor sie gespeichert wird (GWG-Grenze, 10-Tage-Regel, Geschenke) */
export function buchungsHinweise(b: Pick<Betriebsbuchung, 'kategorie' | 'bruttoCent' | 'ustSatz' | 'datum'>, kleinunternehmer: boolean): string[] {
  const h: string[] = [];
  const { netto } = nettoUndSteuer(b, kleinunternehmer);
  if (b.kategorie === 'gwg' && netto > 80000) h.push('Über 800 € netto ist das kein GWG mehr: Das Wirtschaftsgut muss über die Nutzungsdauer abgeschrieben werden (AfA). In WISO Steuer als Anlagegut mit Abschreibung (AfA) erfassen statt hier als Betriebsausgabe.');
  if (b.kategorie !== 'gwg' && b.kategorie !== 'ust_zahlung' && b.kategorie !== 'einnahme_sonstige' && b.kategorie !== 'ust_erstattung' && b.kategorie !== 'raum' && b.kategorie !== 'versicherung' && b.kategorie !== 'beratung' && b.kategorie !== 'fremd' && b.kategorie !== 'kfz_leasing' && b.kategorie !== 'kfz_steuer' && netto > 80000)
    h.push('Ein Betrag über 800 € netto – falls das ein Gegenstand ist, den ihr länger als ein Jahr nutzt (z. B. Laptop, Fahrrad), muss er abgeschrieben werden (AfA).');
  if (b.kategorie === 'geschenke' && netto > 5000) h.push('Geschenke über 50 € netto pro Person und Jahr sind nicht als Betriebsausgabe abziehbar.');
  if ((b.kategorie === 'ust_zahlung' || b.kategorie === 'ust_erstattung') && /-01-(0[1-9]|10)$/.test(b.datum))
    h.push('Zahlung zwischen 1. und 10. Januar: Umsatzsteuer-Zahlungen für das Vorjahr gehören nach der 10-Tage-Regel (§ 11 EStG) noch ins alte Jahr. Dann das Datum auf den 31.12. setzen.');
  if (b.kategorie === 'kfz_leasing' || b.kategorie === 'kfz_steuer' || b.kategorie === 'fahrzeug')
    h.push('Kosten des Firmenwagens hier voll als „Nur beruflich“ erfassen. Die private Nutzung (1-%-Regel oder Fahrtenbuch) tragt ihr in WISO Steuer ein.');
  if (b.kategorie === 'bewirtung') h.push('Bewirtungsbeleg aufheben und Anlass sowie Teilnehmer notieren (z. B. in der Beschreibung).');
  return h;
}

/** Kleinunternehmer-Grenzen (§ 19 UStG seit 2025): Vorjahr max. 25.000 €, laufendes Jahr max. 100.000 € Umsatz */
export function kleinunternehmerWarnung(rechnungen: IndexEintrag[], jahr: number): string | undefined {
  const summe = (j: number) => rechnungen.filter((r) => r.datum.startsWith(String(j)) && r.status !== 'storniert' && (r.art === 'rechnung' || r.art === 'storno')).reduce((s, r) => s + r.bruttoCent, 0);
  const vj = summe(jahr - 1), lj = summe(jahr);
  if (lj > 10000000) return `Achtung: Der Umsatz ${jahr} liegt über 100.000 €. Ab dem Umsatz, der die Grenze überschreitet, gilt die Kleinunternehmerregelung nicht mehr – Rechnungen müssen ab dann Umsatzsteuer ausweisen. In den Firmendaten den Kleinunternehmer-Haken entfernen und das Finanzamt informieren.`;
  if (vj > 2500000) return `Der Umsatz ${jahr - 1} lag über 25.000 €. Dann ist die Kleinunternehmerregelung ${jahr} nicht mehr möglich – bitte prüfen und ggf. in den Firmendaten abschalten.`;
  if (lj > 2000000) return `Hinweis: Der Umsatz ${jahr} nähert sich 25.000 €. Liegt er am Jahresende darüber, ist die Kleinunternehmerregelung im nächsten Jahr nicht mehr möglich.`;
  return undefined;
}

/**
 * Monatlich wiederkehrende Ausgaben (z. B. Leasingrate): erzeugt für jeden Monat nach der Vorlage bis heute
 * die noch fehlende Buchung – am selben Tag (Monatsende, falls es den Tag nicht gibt). Die id ist
 * `<Vorlage>-<JJJJ-MM>`, so entsteht auch bei mehreren Geräten nie eine Buchung doppelt.
 */
export function faelligeDauerbuchungen(liste: Betriebsbuchung[], heute: string): Betriebsbuchung[] {
  const ids = new Set(liste.map((b) => b.id));
  const neu: Betriebsbuchung[] = [];
  for (const v of liste) {
    if (!v.monatlich || v.korrigiertDurch || v.korrekturZu) continue;
    const tag = Number(v.datum.slice(8, 10));
    let [j, m] = v.datum.slice(0, 7).split('-').map(Number);
    for (let i = 0; i < 600; i++) {
      m++; if (m > 12) { m = 1; j++; }
      const monat = `${j}-${String(m).padStart(2, '0')}`;
      if (v.monatlich.bis && monat > v.monatlich.bis) break;
      const letzter = new Date(Date.UTC(j, m, 0)).getUTCDate();
      const datum = `${monat}-${String(Math.min(tag, letzter)).padStart(2, '0')}`;
      if (datum > heute) break;
      const id = `${v.id}-${monat}`;
      if (ids.has(id) || v.monatlich.ohne?.includes(monat)) continue;
      neu.push({ id, datum, beschreibung: v.beschreibung, kategorie: v.kategorie, bruttoCent: v.bruttoCent, ustSatz: v.ustSatz, aus: v.id, quelle: `Monatlich wiederkehrend · Beleg/Vertrag bei der Buchung vom ${v.datum.split('-').reverse().join('.')}` });
    }
  }
  return neu;
}

/** Monats-Check: was fehlt noch für eine saubere Buchführung? */
export function monatsCheck(betrieb: Betriebsbuchung[], bank: { betragCent: number; rechnung?: string; ignoriert?: boolean; datum: string }[], heute: string): { ohneBeleg: number; zahlungenOffen: number } {
  const jahr = heute.slice(0, 4);
  // Automatische Monatsbuchungen sind über die Vorlage belegt (Vertrag) – dort zählt der fehlende Beleg einmal
  const braucht = (b: Betriebsbuchung) => !['ust_zahlung', 'ust_erstattung', 'bank'].includes(b.kategorie) && !b.korrekturZu && !b.korrigiertDurch && !b.aus && b.bruttoCent > 0 && !EUER_KATEGORIEN.find((k) => k.wert === b.kategorie)?.einnahme;
  const ohneBeleg = betrieb.filter((b) => (b.datum.startsWith(jahr) || b.monatlich) && braucht(b) && !b.beleg).length;
  const zahlungenOffen = bank.filter((u) => u.betragCent > 0 && !u.rechnung && !u.ignoriert && u.datum.startsWith(jahr)).length;
  return { ohneBeleg, zahlungenOffen };
}
