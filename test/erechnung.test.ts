/** Erzeugt alle Testfälle als XRechnung + ZUGFeRD und prüft sie nach den KoSIT-Regeln. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { validate } from 'xrechnung-validator';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, PDFHexString, PDFString, decodePDFRawStream } from '@cantoo/pdf-lib';
import { erzeugeXRechnung, erzeugeZugferd } from '../src/kern/erechnung';
import { erzeugeRechnungsPdf } from '../src/kern/pdf';
import * as B from './beispiele';

const schriften = {
  normal: new Uint8Array(readFileSync(new URL('../public/fonts/Inter-Regular.ttf', import.meta.url))),
  fett: new Uint8Array(readFileSync(new URL('../public/fonts/Inter-SemiBold.ttf', import.meta.url))),
};
const AUS = process.env.AUSGABE ?? '/tmp/erechnung-test';
mkdirSync(AUS, { recursive: true });

async function eingebettetesXml(pdf: Uint8Array): Promise<{ name: string; xml: string; afRel?: string }> {
  const doc = await PDFDocument.load(pdf);
  const names = doc.catalog.lookup(PDFName.of('Names'), PDFDict);
  const ef = names.lookup(PDFName.of('EmbeddedFiles'), PDFDict);
  const arr = ef.lookup(PDFName.of('Names'), PDFArray);
  const name = (arr.lookup(0) as PDFString | PDFHexString).decodeText();
  const spec = arr.lookup(1, PDFDict);
  const stream = spec.lookup(PDFName.of('EF'), PDFDict).lookup(PDFName.of('F')) as PDFRawStream;
  const xml = new TextDecoder().decode(decodePDFRawStream(stream).decode());
  const afRel = spec.lookup(PDFName.of('AFRelationship'))?.toString();
  return { name, xml, afRel };
}

const faelle: [string, any, any, any][] = [
  ['1-regelbesteuert-19-7', B.rechnungGemischt, B.firmaRegel, B.kundeFirma],
  ['2-kleinunternehmer', B.rechnungKlein, B.firmaKlein, B.kundeFirma],
  ['3-behoerde-leitweg', B.rechnungBehoerde, B.firmaRegel, B.kundeBehoerde],
  ['4-storno', B.storno, B.firmaRegel, B.kundeFirma],
  ['5-eu-reverse-charge', B.rechnungReverseCharge, B.firmaRegel, B.kundeEU],
  ['6-eu-ig-lieferung', B.rechnungIgLieferung, B.firmaRegel, B.kundeEU],
  ['7-ausfuhr-drittland', B.rechnungAusfuhr, B.firmaRegel, B.kundeCH],
  ['8-drittland-leistung', B.rechnungDrittlandLeistung, B.firmaRegel, B.kundeCH],
  ['9-rabatt-prozent', B.rechnungRabattProzent, B.firmaRegel, B.kundeFirma],
  ['10-rabatt-betrag', B.rechnungRabattBetrag, B.firmaRegel, B.kundeFirma],
  ['11-storno-mit-rabatt', B.stornoRabatt, B.firmaRegel, B.kundeFirma],
  ['12-bau-13b', B.rechnungBau13b, B.firmaRegel, B.kundeBau],
  ['13-fernverkauf-at', B.rechnungFernverkaufAT, B.firmaRegel, B.kundePrivatAT],
  ['14-edienst-fi-25-5', B.rechnungEdienstFI, B.firmaRegel, B.kundePrivatFI],
  ['15-differenz-25a', B.rechnungDifferenz, B.firmaRegel, B.kundePrivatDE],
  ['16-photovoltaik', B.rechnungPV, B.firmaRegel, B.kundePrivatDE],
  ['17-gemischt-steuerfrei', B.rechnungGemischtSteuerfrei, B.firmaRegel, B.kundeFirma],
];

let fehler = 0;
for (const [name, r, f, k] of faelle) {
  const xr = await erzeugeXRechnung(r, f, k);
  writeFileSync(`${AUS}/${name}.xrechnung.xml`, xr);
  const v1 = await validate(xr);

  const sicht = await erzeugeRechnungsPdf(r, f, k, schriften);
  const zf = await erzeugeZugferd(r, f, k, sicht);
  writeFileSync(`${AUS}/${name}.zugferd.pdf`, zf);
  const ein = await eingebettetesXml(zf);
  writeFileSync(`${AUS}/${name}.zugferd-eingebettet.xml`, ein.xml);
  const v2 = await validate(ein.xml);

  const ok = v1.valid && v2.valid && ein.name === 'factur-x.xml';
  if (!ok) fehler++;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
  console.log(`    XRechnung: ${v1.valid ? 'gültig' : 'UNGÜLTIG'} (${v1.scenario})`);
  console.log(`    ZUGFeRD:   ${v2.valid ? 'gültig' : 'UNGÜLTIG'} (${v2.scenario}), Anhang ${ein.name}, AFRelationship ${ein.afRel}`);
  for (const e of [...v1.errors, ...v2.errors, ...v1.schemaErrors, ...v2.schemaErrors]) console.log('      -', (e as any).code ?? '', (e as any).text ?? (e as any).message);
  for (const w of [...v1.warnings, ...v2.warnings]) console.log('      (Warnung)', (w as any).code, (w as any).text);
}
console.log(fehler ? `\n${fehler} Testfall/-fälle fehlgeschlagen` : '\nAlle Testfälle gültig.');
process.exit(fehler ? 1 : 0);
