/**
 * Datenträgerüberlassung (Z3, § 147 Abs. 6 AO) im „Beschreibungsstandard“ der Finanzverwaltung:
 * CSV-Tabellen + index.xml + gdpdu-01-09-2004.dtd. So lassen sich die Daten direkt in die
 * Prüfsoftware der Betriebsprüfung (IDEA) einlesen – wie bei den großen Buchhaltungsprogrammen.
 */
import { GDPDU_DTD } from './gdpdu-dtd';

export type Spaltentyp = 'text' | 'datum' | 'betrag' | 'zahl';
export interface Spalte { name: string; beschreibung: string; typ: Spaltentyp }
export interface Tabelle { datei: string; name: string; beschreibung: string; spalten: Spalte[]; zeilen: (string | number | undefined | null)[][] }

const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Ein Feld für die CSV: Text immer in Anführungszeichen, Zahlen und Datum ohne */
export function csvFeld(wert: string | number | undefined | null, typ: Spaltentyp): string {
  if (wert === undefined || wert === null || wert === '') return typ === 'text' ? '""' : '';
  const s = String(wert);
  if (typ === 'text') return `"${s.replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`;
  return s;
}

export function tabelleCsv(t: Tabelle): string {
  const kopf = t.spalten.map((s) => csvFeld(s.name, 'text')).join(';');
  const rumpf = t.zeilen.map((z) => t.spalten.map((s, i) => csvFeld(z[i], s.typ)).join(';'));
  // BOM: Excel zeigt Umlaute richtig; die Prüfsoftware liest ab Zeile 2 (Kopfzeile wird übersprungen)
  return '\uFEFF' + [kopf, ...rumpf].join('\r\n') + '\r\n';
}

function spalteXml(s: Spalte): string {
  const typ = s.typ === 'text' ? '<AlphaNumeric />'
    : s.typ === 'datum' ? '<Date><Format>YYYY-MM-DD</Format></Date>'
    : s.typ === 'betrag' ? '<Numeric><Accuracy>2</Accuracy></Numeric>'
    : '<Numeric />';
  return `        <VariableColumn>\n          <Name>${xmlText(s.name)}</Name>\n          <Description>${xmlText(s.beschreibung)}</Description>\n          ${typ}\n        </VariableColumn>`;
}

export function indexXml(tabellen: Tabelle[], lieferant: { name: string; ort: string; kommentar: string }): string {
  const t = tabellen.map((x) => `    <Table>
      <URL>${xmlText(x.datei)}</URL>
      <Name>${xmlText(x.name)}</Name>
      <Description>${xmlText(x.beschreibung)}</Description>
      <UTF8 />
      <DecimalSymbol>,</DecimalSymbol>
      <DigitGroupingSymbol>.</DigitGroupingSymbol>
      <Range>
        <From>2</From>
      </Range>
      <VariableLength>
        <ColumnDelimiter>;</ColumnDelimiter>
        <RecordDelimiter>&#13;&#10;</RecordDelimiter>
        <TextEncapsulator>"</TextEncapsulator>
${x.spalten.map(spalteXml).join('\n')}
      </VariableLength>
    </Table>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE DataSet SYSTEM "gdpdu-01-09-2004.dtd">
<DataSet>
  <Version>1.0</Version>
  <DataSupplier>
    <Name>${xmlText(lieferant.name)}</Name>
    <Location>${xmlText(lieferant.ort)}</Location>
    <Comment>${xmlText(lieferant.kommentar)}</Comment>
  </DataSupplier>
  <Media>
    <Name>Datenexport</Name>
${t}
  </Media>
</DataSet>
`;
}

/** Alle Dateien des Beschreibungsstandards */
export function gdpduDateien(tabellen: Tabelle[], lieferant: { name: string; ort: string; kommentar: string }): Record<string, Uint8Array> {
  const enc = new TextEncoder();
  const d: Record<string, Uint8Array> = {};
  for (const t of tabellen) d[t.datei] = enc.encode(tabelleCsv(t));
  d['index.xml'] = enc.encode(indexXml(tabellen, lieferant));
  d['gdpdu-01-09-2004.dtd'] = enc.encode(GDPDU_DTD);
  return d;
}
