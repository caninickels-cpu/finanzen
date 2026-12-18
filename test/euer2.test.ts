// Anlage-EÜR-Zuordnung, wiederkehrende Ausgaben, Monats-Check, Belegverkleinerung, Archiv-Umfang
import { auswertung, faelligeDauerbuchungen, monatsCheck, EUER_KATEGORIEN } from '../src/kern/euer';
import { zielGroesse, sollVerkleinern } from '../src/kern/bildklein';
// @ts-ignore – JS-Modul des Servers
import { zuArchivieren } from '../api/archiv.js';
let f = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) f++; };
const B = (x: any) => ({ id: Math.random().toString(36).slice(2), beschreibung: 'x', ustSatz: 19, ...x });

// Anlage EÜR
const a = auswertung('2026', [], [
  B({ datum: '2026-02-01', kategorie: 'kfz_leasing', bruttoCent: 35700 }),
  B({ datum: '2026-02-03', kategorie: 'kfz_steuer', bruttoCent: 20000, ustSatz: 0 }),
  B({ datum: '2026-02-05', kategorie: 'fahrzeug', bruttoCent: 11900 }),
  B({ datum: '2026-02-06', kategorie: 'bank', bruttoCent: 900, ustSatz: 0 }),
  B({ datum: '2026-02-07', kategorie: 'sonstige', bruttoCent: 1190 }),
  B({ datum: '2026-02-08', kategorie: 'bewirtung', bruttoCent: 11900 }),
  B({ datum: '2026-02-09', kategorie: 'einnahme_sonstige', bruttoCent: 11900 }),
] as any, false);
const z = (t: string) => a.anlageAusgaben.find((x) => x.anlage === t)?.betrag;
pruef(z('Kfz-Kosten: Leasingkosten') === 30000 && z('Kfz-Kosten: Steuern, Versicherungen und Maut') === 20000 && z('Kfz-Kosten: Sonstige tatsächliche Fahrtkosten') === 10000, 'Kfz-Kosten getrennt nach Leasing / Steuer+Versicherung / sonstige Fahrtkosten');
pruef(z('Übrige unbeschränkt abziehbare Betriebsausgaben') === 900 + 1000, 'Kontoführung und Sonstiges zusammen unter „Übrige unbeschränkt abziehbare Betriebsausgaben“');
pruef(z('Bewirtungsaufwendungen – abziehbar (70 %)') === 7000 && z('Bewirtungsaufwendungen – nicht abziehbar (30 %)') === 3000, 'Bewirtung getrennt nach abziehbar / nicht abziehbar');
const summeAnlage = a.anlageAusgaben.filter((x) => !x.hinweis).reduce((s, x) => s + x.betrag, 0);
pruef(summeAnlage === a.ausgabenGesamt, 'Summe der Anlage-EÜR-Felder = Summe Betriebsausgaben (nicht abziehbarer Teil nicht mitgezählt)');
const e = (t: string) => a.anlageEinnahmen.find((x) => x.anlage === t)?.betrag;
pruef(e('Umsatzsteuerpflichtige Betriebseinnahmen') === 10000 && e('Vereinnahmte Umsatzsteuer') === 1900, 'Sonstige Einnahme mit 19 %: Netto als steuerpflichtige Einnahme, USt als vereinnahmte USt (vorher fehlte die USt)');
pruef(a.anlageEinnahmen.reduce((s, x) => s + x.betrag, 0) === a.einnahmenGesamt, 'Summe der Einnahme-Felder = Summe Betriebseinnahmen');
const ku = auswertung('2026', [{ id: 'r', nummer: 'R1', art: 'rechnung', status: 'ausgestellt', datum: '2026-01-01', bezahltAm: '2026-01-10', nettoCent: 50000, bruttoCent: 50000, kundeName: 'K' }] as any, [], true);
pruef(ku.anlageEinnahmen.length === 1 && ku.anlageEinnahmen[0].anlage === 'Betriebseinnahmen als umsatzsteuerlicher Kleinunternehmer', 'Kleinunternehmer: Einnahmen im Kleinunternehmer-Feld, keine USt-Felder');
pruef(EUER_KATEGORIEN.every((k) => k.anlage), 'Jede Kategorie hat ein Feld der Anlage EÜR');

// Wiederkehrende Ausgaben
const v = { id: 'L', datum: '2026-01-31', beschreibung: 'Leasing', kategorie: 'kfz_leasing', bruttoCent: 35700, ustSatz: 19, monatlich: {}, beleg: 'x.pdf' } as any;
const n1 = faelligeDauerbuchungen([v], '2026-04-15');
pruef(n1.map((x) => x.datum).join() === '2026-02-28,2026-03-31', 'Monatlich am 31.: Februar → 28., März → 31., April erst ab dem 30.');
pruef(faelligeDauerbuchungen([v, ...n1], '2026-04-15').length === 0, 'Bereits gebuchte Monate werden nicht doppelt erzeugt');
pruef(faelligeDauerbuchungen([{ ...v, monatlich: { bis: '2026-02' } }], '2026-12-31').length === 1, 'Beendete Wiederholung bucht nach dem letzten Monat nichts mehr');
pruef(faelligeDauerbuchungen([{ ...v, monatlich: { ohne: ['2026-02'] } }], '2026-03-31').map((x) => x.datum).join() === '2026-03-31', 'Gelöschter Monat wird nicht neu erzeugt');
pruef(faelligeDauerbuchungen([{ ...v, korrigiertDurch: 'k' }], '2026-12-31').length === 0, 'Stornierte Vorlage bucht nicht weiter');

// Monats-Check
const mc = monatsCheck([
  v, ...n1,
  B({ datum: '2026-03-01', kategorie: 'buero', bruttoCent: 500 }),
  B({ datum: '2026-03-02', kategorie: 'bank', bruttoCent: 500, ustSatz: 0 }),
  B({ datum: '2025-03-02', kategorie: 'buero', bruttoCent: 500 }),
] as any, [{ betragCent: 1000, datum: '2026-03-01' }, { betragCent: 1000, datum: '2026-03-01', rechnung: 'R1' }, { betragCent: -500, datum: '2026-03-01' }], '2026-04-15');
pruef(mc.ohneBeleg === 1 && mc.zahlungenOffen === 1, 'Monats-Check: 1 Ausgabe ohne Beleg (Leasing über Vertrag belegt, Bankgebühr ausgenommen), 1 Zahlungseingang offen');

// Belegfotos
pruef(JSON.stringify(zielGroesse(4032, 3024)) === JSON.stringify({ b: 2000, h: 1500 }) && JSON.stringify(zielGroesse(800, 600)) === JSON.stringify({ b: 800, h: 600 }), 'Handyfoto 4032×3024 → 2000×1500, kleine Bilder bleiben');
pruef(sollVerkleinern('IMG_1.JPG', '', 3_000_000) && !sollVerkleinern('rechnung.pdf', 'application/pdf', 3_000_000) && !sollVerkleinern('x.jpg', 'image/jpeg', 200_000), 'Nur große Fotos werden verkleinert, PDFs nie');

// Archiv-Umfang
pruef(zuArchivieren('verfahrensdoku/2026-12-18_x_Verfahrensdokumentation.pdf') && zuArchivieren('firmen/a/bank/importe/x.csv') && !zuArchivieren('haushalt/ausgaben.json') && !zuArchivieren('firmen/a/privat.json'), 'Archiv: Verfahrensdoku und Kontoauszüge ja, Haushalt und Privat nein');
if (f) process.exit(1);
