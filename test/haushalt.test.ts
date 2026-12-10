import { proMonat } from '../src/kern/haushalt';
import { auswertung, nettoUndSteuer } from '../src/kern/euer';
let fehler = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) fehler++; };
pruef(proMonat({ id: '', name: 'Kfz', betragCent: 60000, intervall: 'jaehrlich', gruppe: 'versicherung' }) === 5000, 'Jahresbeitrag 600 € → 50 €/Monat');
pruef(proMonat({ id: '', name: 'GEZ', betragCent: 5508, intervall: 'vierteljaehrlich', gruppe: 'vertraege' }) === 1836, 'Quartal 55,08 € → 18,36 €/Monat');
const ns = nettoUndSteuer({ bruttoCent: 11900, ustSatz: 19 }, false);
pruef(ns.netto === 10000 && ns.steuer === 1900, '119 € brutto → 100 € netto + 19 € Vorsteuer');
pruef(nettoUndSteuer({ bruttoCent: 11900, ustSatz: 19 }, true).netto === 11900, 'Kleinunternehmer: brutto = Ausgabe');
const r: any[] = [
  { nummer: 'RE-1', art: 'rechnung', status: 'ausgestellt', datum: '2026-12-01', bezahltAm: '2026-12-10', kundeName: 'A', nettoCent: 100000, bruttoCent: 119000 },
  { nummer: 'RE-2', art: 'rechnung', status: 'ausgestellt', datum: '2026-12-20', bezahltAm: '2027-01-05', kundeName: 'B', nettoCent: 50000, bruttoCent: 59500 },
  { nummer: 'RE-3', art: 'rechnung', status: 'ausgestellt', datum: '2026-06-01', kundeName: 'C', nettoCent: 70000, bruttoCent: 83300 },
];
const b: any[] = [
  { id: '1', datum: '2026-03-01', beschreibung: 'Laptop', kategorie: 'gwg', bruttoCent: 71400, ustSatz: 19 },
  { id: '2', datum: '2026-04-10', beschreibung: 'USt Q1', kategorie: 'ust_zahlung', bruttoCent: 20000, ustSatz: 0 },
  { id: '3', datum: '2025-12-01', beschreibung: 'Vorjahr', kategorie: 'sonstige', bruttoCent: 10000, ustSatz: 19 },
];
const a = auswertung('2026', r, b, false);
pruef(a.umsatzNetto === 100000 && a.umsatzsteuer === 19000, 'Nur im Jahr bezahlte Rechnungen zählen (Zuflussprinzip)');
pruef(a.vorsteuer === 11400 && a.ausgaben[0].netto === 60000, 'Vorsteuer und Nettoausgabe getrennt');
pruef(a.ustZahlungen === 20000, 'USt-Zahlung ans Finanzamt ist Betriebsausgabe');
pruef(a.ergebnis === 119000 - (60000 + 11400 + 20000), `Ergebnis ${a.ergebnis / 100} €`);
process.exit(fehler ? 1 : 0);
