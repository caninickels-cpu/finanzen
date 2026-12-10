import { readFileSync } from 'node:fs';
import { liesKontoauszug, abgleich } from '../src/kern/bank';
let fehler = 0;
const pruef = (ok: boolean, text: string) => { console.log(`${ok ? '✓' : '✗'} ${text}`); if (!ok) fehler++; };
const cb = liesKontoauszug(new Uint8Array(readFileSync('test/bank/commerzbank.csv')), 'commerzbank.csv');
pruef(cb.format === 'Commerzbank (CSV)' && cb.umsaetze.length === 3, `Commerzbank: ${cb.format}, ${cb.umsaetze.length} Umsätze`);
pruef(cb.umsaetze[0].betragCent === 277777 && cb.umsaetze[1].betragCent === -3995 && cb.umsaetze[0].datum === '2026-12-11', 'Commerzbank: Beträge/Datum');
pruef(cb.umsaetze[0].name.startsWith('Bäckerei Schmidt'), `Commerzbank: Name „${cb.umsaetze[0].name}“`);
const db = liesKontoauszug(new Uint8Array(readFileSync('test/bank/deutschebank.csv')), 'export.csv');
pruef(db.format === 'Deutsche Bank (CSV)' && db.umsaetze.length === 2, `Deutsche Bank: ${db.format}, ${db.umsaetze.length} Umsätze (Kontostand-Zeile ignoriert)`);
pruef(db.konto === 'DE02120300000000202051', `Deutsche Bank: eigenes Konto ${db.konto}`);
pruef(db.umsaetze[0].betragCent === 69250 && db.umsaetze[1].betragCent === -5949, 'Deutsche Bank: Soll/Haben');
pruef(db.umsaetze[0].name === 'Bäckerei Schmidt GmbH' && db.umsaetze[0].iban === 'DE44500105175407324931', 'Deutsche Bank: Name/IBAN');
const offen = [
  { nummer: 'RE-2026-0001', bruttoCent: 277777, kundeName: 'Bäckerei Schmidt GmbH' },
  { nummer: 'AF-2026-0001', bruttoCent: 69250, kundeName: 'Bäckerei Schmidt GmbH' },
  { nummer: 'RE-2026-0002', bruttoCent: 69250, kundeName: 'Meier KG' },
];
const v1 = abgleich(cb.umsaetze[0], offen);
pruef(v1?.nummer === 'RE-2026-0001' && v1.sicher, `Abgleich Nummer+Betrag: ${JSON.stringify(v1)}`);
const v2 = abgleich(db.umsaetze[0], offen);
pruef(v2?.nummer === 'AF-2026-0001' && v2.sicher, `Abgleich „AF 2026 0001“ mit Leerzeichen: ${JSON.stringify(v2)}`);
const v3 = abgleich(cb.umsaetze[2], offen);
pruef(v3 === undefined, `Betrag mehrdeutig (2 offene über 692,50) → kein Vorschlag: ${JSON.stringify(v3)}`);
pruef(abgleich(cb.umsaetze[1], offen) === undefined, 'Ausgang wird nicht zugeordnet');
const nochmal = liesKontoauszug(new Uint8Array(readFileSync('test/bank/commerzbank.csv')), 'commerzbank.csv');
pruef(nochmal.umsaetze.map((u) => u.id).join() === cb.umsaetze.map((u) => u.id).join(), 'Gleiche IDs bei erneutem Import (keine Dubletten)');
process.exit(fehler ? 1 : 0);
