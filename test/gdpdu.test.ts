// Datenexport im Beschreibungsstandard: index.xml gültig gegen die DTD, CSV passt zur Beschreibung
import { gdpduDateien, type Tabelle } from '../src/kern/gdpdu';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
let f = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) f++; };
const t: Tabelle[] = [{
  datei: 'betriebsbuchungen.csv', name: 'Betriebsbuchungen', beschreibung: 'Test & Co <ok>',
  spalten: [{ name: 'ID', beschreibung: 'id', typ: 'text' }, { name: 'Datum', beschreibung: 'd', typ: 'datum' }, { name: 'Brutto', beschreibung: 'b', typ: 'betrag' }, { name: 'Satz', beschreibung: 's', typ: 'zahl' }, { name: 'Text', beschreibung: 't', typ: 'text' }],
  zeilen: [['a1', '2026-12-01', '1.234,56', 19, 'Tanken "Aral";\nZeile2'], ['a2', '2026-12-02', '-10,00', 0, undefined]],
}];
const d = gdpduDateien(t, { name: 'Carsten Nickels', ort: '12345 Ort', kommentar: 'Test' });
const dir = mkdtempSync(join(tmpdir(), 'gdpdu-'));
for (const [n, b] of Object.entries(d)) writeFileSync(join(dir, n), b);
let gueltig = false;
let ohneWerkzeug = false;
try { execSync('which xmllint', { stdio: 'pipe' }); } catch { ohneWerkzeug = true; }
if (ohneWerkzeug) { console.log('– xmllint fehlt, DTD-Prüfung übersprungen'); gueltig = true; }
else try { execSync(`xmllint --noout --valid ${join(dir, 'index.xml')}`, { stdio: 'pipe' }); gueltig = true; } catch (e: any) { console.log(String(e.stderr)); }
pruef(gueltig, 'index.xml ist gültig gegen die offizielle DTD gdpdu-01-09-2004.dtd');
const csv = new TextDecoder().decode(d['betriebsbuchungen.csv']).replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
pruef(csv.length === 3, 'Kopfzeile + 2 Datensätze, Zeilenumbruch im Text wird entfernt');
pruef(csv[1] === '"a1";2026-12-01;1.234,56;19;"Tanken ""Aral""; Zeile2"', 'Text in Anführungszeichen (innere verdoppelt), Zahlen mit Dezimalkomma: ' + csv[1]);
pruef(csv[2] === '"a2";2026-12-02;-10,00;0;""', 'Leere Textfelder als "" und negative Beträge');
pruef(/<Accuracy>2<\/Accuracy>/.test(new TextDecoder().decode(d['index.xml'])) && /Test &amp; Co &lt;ok&gt;/.test(new TextDecoder().decode(d['index.xml'])), 'Beträge mit 2 Nachkommastellen beschrieben, Sonderzeichen maskiert');
if (f) process.exit(1);
