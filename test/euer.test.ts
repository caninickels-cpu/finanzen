// EÜR aus Sicht der Betriebsprüfung: Zufluss/Abfluss, Storno mit Erstattung, Bewirtung 70 %, Hinweise
import { auswertung, buchungsHinweise, festgeschrieben, kleinunternehmerWarnung } from '../src/kern/euer';
let f = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) f++; };
const r = (x: any) => ({ id: x.nummer, status: 'ausgestellt', kundeName: 'K', pfad: '', sha256: { pdf: '', xml: '' }, ausgestelltAm: '', ausgestelltVon: '', ...x });
const rechnungen = [
  r({ nummer: 'R-1', art: 'rechnung', datum: '2026-12-20', nettoCent: 100000, bruttoCent: 119000, bezahltAm: '2027-01-05' }),
  r({ nummer: 'R-2', art: 'rechnung', datum: '2026-03-01', nettoCent: 50000, bruttoCent: 59500, bezahltAm: '2026-03-10', status: 'storniert' }),
  r({ nummer: 'R-3', art: 'storno', datum: '2026-04-01', nettoCent: -50000, bruttoCent: -59500, bezahltAm: '2026-04-15', bezugNummer: 'R-2' }),
  r({ nummer: 'R-4', art: 'rechnung', datum: '2026-05-01', nettoCent: 20000, bruttoCent: 23800 }),
];
const a26 = auswertung('2026', rechnungen as any, [], false);
pruef(a26.umsatzNetto === 0 && a26.umsatzsteuer === 0, 'Storno einer bezahlten Rechnung mit Erstattung hebt die Einnahme auf (2026: 0 €)');
const a27 = auswertung('2027', rechnungen as any, [], false);
pruef(a27.umsatzNetto === 100000 && a27.umsatzsteuer === 19000, 'Zufluss im Jahr der Zahlung: Rechnung Dez. 2026, bezahlt Jan. 2027 → zählt 2027');
pruef(!a26.rechnungen.some((x) => x.nummer === 'R-4'), 'Unbezahlte Rechnung ist noch keine Einnahme');
const bew = auswertung('2026', [], [{ id: 'b', datum: '2026-06-01', beschreibung: 'Essen mit Kunde', kategorie: 'bewirtung', bruttoCent: 11900, ustSatz: 19 }] as any, false);
pruef(bew.ausgaben[0].netto === 7000 && bew.vorsteuer === 1900 && bew.nichtAbziehbar === 3000, 'Bewirtung: 70 % der Nettokosten als Ausgabe, volle Vorsteuer');
pruef(buchungsHinweise({ kategorie: 'gwg', bruttoCent: 119000, ustSatz: 19, datum: '2026-05-01' }, false).some((h) => h.includes('AfA')), 'GWG über 800 € netto → Hinweis auf Abschreibung');
pruef(buchungsHinweise({ kategorie: 'ust_zahlung', bruttoCent: 50000, ustSatz: 0, datum: '2027-01-08' }, false).some((h) => h.includes('10-Tage-Regel')), 'USt-Zahlung am 8. Januar → Hinweis 10-Tage-Regel');
const ku = [r({ nummer: 'K-1', art: 'rechnung', datum: '2025-06-01', nettoCent: 2600000, bruttoCent: 2600000 })];
pruef(!!kleinunternehmerWarnung(ku as any, 2026)?.includes('25.000'), 'Kleinunternehmer: Vorjahr über 25.000 € → Warnung');
pruef(!festgeschrieben('2026-11-30', '2026-12-10') && festgeschrieben('2026-11-30', '2026-12-11'), 'Festschreibung: November-Buchung bis 10.12. änderbar, ab 11.12. festgeschrieben');
pruef(festgeschrieben('2026-12-05', '2027-01-11') && !festgeschrieben('2026-12-05', '2027-01-10'), 'Festschreibung über den Jahreswechsel (Dezember → 11. Januar)');
const korr = auswertung('2026', [], [
  { id: 'a', datum: '2026-03-01', beschreibung: 'Drucker', kategorie: 'buero', bruttoCent: 11900, ustSatz: 19, korrigiertDurch: 'k' },
  { id: 'k', datum: '2026-05-01', beschreibung: 'Korrektur', kategorie: 'buero', bruttoCent: -11900, ustSatz: 19, korrekturZu: 'a' },
] as any, false);
pruef(korr.ausgabenGesamt === 0 && korr.vorsteuer === 0, 'Korrekturbuchung hebt Ausgabe und Vorsteuer vollständig auf');
if (f) process.exit(1);
