import { belegAusText, findeBetrag } from '../src/kern/belegtext';
let f = 0;
const pruef = (ok: boolean, t: string, ist?: unknown) => { console.log(`${ok ? '✓' : '✗'} ${t}${ok ? '' : ' → ' + JSON.stringify(ist)}`); if (!ok) f++; };

const rewe = `REWE Markt GmbH
Hauptstraße 12
10115 Berlin
UID Nr.: DE812706034
EUR
HAFERMILCH 1,99 B
BROT 3,49 B
KAFFEE 8,99 B
--------------------------------
SUMME EUR 14,47
Geg. EC-Cash EUR 14,47
Steuer % Netto Steuer Brutto
B= 7,0% 13,52 0,95 14,47
Datum: 08.12.2026 Uhrzeit: 18:22:51`;
let b = belegAusText(rewe);
pruef(b.bruttoCent === 1447, 'Kassenbon: Summe 14,47', b.bruttoCent);
pruef(b.datum === '2026-12-08', 'Kassenbon: Datum', b.datum);
pruef(b.ustSatz === 7, 'Kassenbon: 7 %', b.ustSatz);
pruef(b.beschreibung === 'REWE Markt GmbH', 'Kassenbon: Händler', b.beschreibung);

const adobe = `Adobe Systems Software Ireland Ltd
Rechnung
Rechnungsnummer: IE1234567
Rechnungsdatum: 03.11.2026
Creative Cloud Fotografie-Abo 1 Monat 9,99 €
Zwischensumme (netto) 9,99 €
MwSt. 19 % 1,90 €
Gesamtbetrag 11,89 €`;
b = belegAusText(adobe);
pruef(b.bruttoCent === 1189, 'Software-Rechnung: Gesamtbetrag', b.bruttoCent);
pruef(b.datum === '2026-11-03', 'Software-Rechnung: Rechnungsdatum', b.datum);
pruef(b.ustSatz === 19, 'Software-Rechnung: 19 %', b.ustSatz);
pruef(b.kategorie === 'software', 'Software-Rechnung: Kategorie Software', b.kategorie);

const hotel = `Hotel am Park
Rechnung Nr. 4711   Datum 2. Dezember 2026
Übernachtung 2 x 89,00 = 178,00
Netto 166,36
USt 7 % 11,64
Zu zahlen: 1.178,00 EUR`;
b = belegAusText(hotel);
pruef(b.bruttoCent === 117800, 'Tausenderpunkt: 1.178,00', b.bruttoCent);
pruef(b.datum === '2026-12-02', 'Datum mit Monatsname', b.datum);
pruef(b.kategorie === 'reise', 'Hotel → Reisekosten', b.kategorie);
pruef(findeBetrag('Total 42.50\nVAT 20% 7.08') === 4250, 'Englischer Beleg mit Punkt', findeBetrag('Total 42.50'));
pruef(findeBetrag('irgendwas 3,20\nnoch was 12,80') === 1280, 'Ohne Stichwort: größter Betrag');
console.log(f ? `${f} Fehler` : 'Belegerkennung: alles ok');
process.exit(f ? 1 : 0);
