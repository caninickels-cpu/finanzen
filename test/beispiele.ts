import type { Firma, Kunde, Rechnung } from '../src/kern/typen';
export const firmaRegel: Firma = {
  id: 'f1', name: 'Müller Webdesign', inhaber: 'Thomas Müller', strasse: 'Hauptstraße 12', plz: '10115', ort: 'Berlin', land: 'DE',
  telefon: '030 1234567', email: 'info@mueller-web.de', steuernummer: '30/123/45678', ustIdNr: 'DE123456789',
  kleinunternehmer: false, bank: 'Berliner Sparkasse', iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX',
  praefix: 'RE', zahlungszielTage: 14,
};
export const firmaKlein: Firma = {
  id: 'f2', name: 'Anna Müller Fotografie', inhaber: 'Anna Müller', strasse: 'Gartenweg 3', plz: '10117', ort: 'Berlin', land: 'DE',
  telefon: '030 7654321', email: 'hallo@anna-foto.de', steuernummer: '30/987/65432', kleinunternehmer: true,
  iban: 'DE02120300000000202051', praefix: 'AF', zahlungszielTage: 7,
};
export const kundeFirma: Kunde = {
  id: 'k1', kundennummer: 'K0001', name: 'Bäckerei Schmidt GmbH', zusatz: 'z. Hd. Frau Schmidt', strasse: 'Brotgasse 5',
  plz: '80331', ort: 'München', land: 'DE', email: 'buchhaltung@baeckerei-schmidt.de', ustIdNr: 'DE987654321', istUnternehmen: true,
};
export const kundeBehoerde: Kunde = {
  id: 'k2', kundennummer: 'K0002', name: 'Stadt Musterstadt – Amt für Digitales', strasse: 'Rathausplatz 1', plz: '12345',
  ort: 'Musterstadt', land: 'DE', leitwegId: '991-12345-67', istUnternehmen: true,
};
export const rechnungGemischt: Rechnung = {
  id: 'r1', art: 'rechnung', status: 'ausgestellt', nummer: 'RE-2026-0001', datum: '2026-12-10', faelligAm: '2026-12-24',
  leistungVon: '2026-11-01', leistungBis: '2026-11-30', betreff: 'Webseite Relaunch', kundeId: 'k1',
  einleitung: 'Vielen Dank für Ihren Auftrag. Wir berechnen Ihnen folgende Leistungen:',
  positionen: [
    { beschreibung: 'Konzeption und Design\nStartseite inkl. zwei Korrekturschleifen', menge: '12,5', einheit: 'HUR', einzelpreisCent: 8500, ustSatz: 19 },
    { beschreibung: 'Umsetzung responsive', menge: '1', einheit: 'LS', einzelpreisCent: 120000, ustSatz: 19 },
    { beschreibung: 'Fachbuch Typografie', menge: '2', einheit: 'C62', einzelpreisCent: 3990, ustSatz: 7 },
  ],
};
export const rechnungKlein: Rechnung = {
  id: 'r2', art: 'rechnung', status: 'ausgestellt', nummer: 'AF-2026-0001', datum: '2026-12-10', faelligAm: '2026-12-17',
  leistungVon: '2026-12-05', kundeId: 'k1', betreff: 'Fotoshooting Produktbilder',
  positionen: [
    { beschreibung: 'Fotoshooting Produktbilder', menge: '4', einheit: 'HUR', einzelpreisCent: 9500, ustSatz: 19 },
    { beschreibung: 'Bildbearbeitung', menge: '25', einheit: 'C62', einzelpreisCent: 1250, ustSatz: 19 },
  ],
};
export const rechnungBehoerde: Rechnung = {
  ...rechnungGemischt, id: 'r3', nummer: 'RE-2026-0002', kundeId: 'k2',
};
export const storno: Rechnung = {
  ...rechnungGemischt, id: 'r4', art: 'storno', nummer: 'RE-2026-0003', datum: '2026-12-11', faelligAm: undefined,
  bezug: { nummer: 'RE-2026-0001', datum: '2026-12-10' }, bemerkung: 'Grund: Falscher Leistungszeitraum',
  positionen: rechnungGemischt.positionen.map((p) => ({ ...p, menge: '-' + p.menge })),
};
