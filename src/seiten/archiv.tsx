import { useEffect, useState } from 'preact/hooks';
import { zipSync } from 'fflate';
import { useApp } from '../app';
import { euro } from '../kern/betraege';
import { EUER_KATEGORIEN } from '../kern/euer';
import { heute } from '../speicher/daten';
import { APPS_SCRIPT, belegPaket, driveTesten, ganzesJahr, inDriveSichern, letztesQuartal, quartal, zippen } from '../kern/paket';
import { Icon } from '../icons';
import { Feld, herunterladen, Unterreiter } from '../ui';

const zufallsSchluessel = () => [...crypto.getRandomValues(new Uint8Array(18))].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 28);

export function Archiv() {
  const { daten, aktion, melde, version } = useApp();
  const fd = daten.aktiv!;
  const [verlauf, setVerlauf] = useState<{ sha: string; datum: string; autor: string; nachricht: string }[]>();

  useEffect(() => {
    daten.gh.verlauf(`firmen/${fd.firma.id}`, 100).then(setVerlauf).catch(() => setVerlauf([]));
  }, [fd.firma.id, version]);

  async function exportieren() {
    await aktion('Erstelle Export (alle Rechnungen + Daten) …', async () => {
      const dateien: Record<string, Uint8Array> = {};
      const basis = `firmen/${fd.firma.id}/`;
      for (const p of daten.archivPfade()) dateien[p.slice(basis.length)] = await daten.dateiBytes(p);
      const zeilen = [['Nummer', 'Art', 'Status', 'Datum', 'Fällig', 'Kunde', 'Netto', 'Brutto', 'Bezahlt am', 'SHA-256 PDF', 'SHA-256 XML'].join(';')];
      for (const e of [...fd.index.rechnungen].reverse())
        zeilen.push([e.nummer, e.art, e.status, e.datum, e.faelligAm ?? '', `"${e.kundeName.replace(/"/g, '""')}"`, euro(e.nettoCent, false), euro(e.bruttoCent, false), e.bezahltAm ?? '', e.sha256.pdf, e.sha256.xml].join(';'));
      dateien['rechnungsausgangsbuch.csv'] = new TextEncoder().encode('﻿' + zeilen.join('\r\n') + '\r\n');
      // Datenzugriff (§ 147 Abs. 6 AO): alle Betriebsbuchungen maschinell auswertbar
      const kat = (w: string) => EUER_KATEGORIEN.find((k) => k.wert === w)?.text ?? w;
      const bz = [['ID', 'Datum (Zahlung)', 'Beschreibung', 'Kategorie', 'Brutto', 'USt-Satz', 'Beleg-Datei', 'Belegname', 'Quelle'].join(';')];
      for (const x of [...fd.betrieb].sort((p, q) => p.datum.localeCompare(q.datum)))
        bz.push([x.id, x.datum, `"${x.beschreibung.replace(/"/g, '""')}"`, `"${kat(x.kategorie)}"`, euro(x.bruttoCent, false), x.ustSatz, x.beleg ? x.beleg.slice(basis.length) : '', `"${(x.belegName ?? '').replace(/"/g, '""')}"`, `"${(x.quelle ?? '').replace(/"/g, '""')}"`].join(';'));
      dateien['betriebsbuchungen.csv'] = new TextEncoder().encode('﻿' + bz.join('\r\n') + '\r\n');
      dateien['LIESMICH.txt'] = new TextEncoder().encode([
        `Datenexport ${fd.firma.name} – erstellt am ${new Date().toLocaleString('de-DE')} mit C&D Finanzen`, '',
        'rechnungsausgangsbuch.csv  alle ausgestellten Rechnungen und Stornos (Nummer, Datum, Kunde, Netto, Brutto, Zahlungsdatum, SHA-256 der Originale)',
        'betriebsbuchungen.csv      alle Betriebseinnahmen/-ausgaben ohne Rechnung (Datum = Zahlungstag, Zufluss-/Abflussprinzip § 11 EStG)',
        'rechnungen/<Jahr>/         Originale: ZUGFeRD-PDF (mit eingebetteter XML), XRechnung-XML und Rechnungsdaten (JSON)',
        'eingang/<Jahr>/            empfangene E-Rechnungen im Original',
        'belege/<Jahr>/             Belege zu den Betriebsbuchungen (Foto/PDF)',
        '*.json                     Stammdaten (Firma, Kunden, Index) im Originalformat', '',
        'CSV: Trennzeichen Semikolon, Dezimalkomma, Zeichensatz UTF-8. Alle Originale liegen zusätzlich unveränderbar (WORM) im Archiv.',
      ].join('\r\n'));
      const zip = zipSync(dateien, { level: 6 });
      herunterladen(zip, `Rechnungen ${fd.firma.name.replace(/[^\p{L}\p{N} _.-]/gu, '')} ${heute()}.zip`, 'application/zip');
    });
  }

  const h = heute();
  const lq = letztesQuartal(h);
  const [jahr, setJahr] = useState(Number(lq.von.slice(0, 4)));
  const [teil, setTeil] = useState<number>(Number(lq.titel.slice(1, 2))); // 1–4 = Quartal, 0 = ganzes Jahr
  const z = teil ? quartal(jahr, teil) : ganzesJahr(jahr);
  const jahre = [...new Set([Number(h.slice(0, 4)), Number(h.slice(0, 4)) - 1, ...fd.index.rechnungen.map((e) => Number(e.datum.slice(0, 4))), ...fd.betrieb.map((x) => Number(x.datum.slice(0, 4)))])].sort((a, b) => b - a);
  const [driveUrl, setDriveUrl] = useState(daten.drive?.url ?? '');
  const [driveKey, setDriveKey] = useState(daten.drive?.schluessel ?? '');
  const [einrichten, setEinrichten] = useState(false);
  const name = fd.firma.name.replace(/[^\p{L}\p{N} _.-]/gu, '');

  async function paketLaden(): Promise<Record<string, Uint8Array> | undefined> {
    return aktion(`Stelle Belege für ${z.titel} zusammen …`, () => belegPaket(daten, fd, z));
  }

  return (
    <>
      <div class="kopfzeile"><div><h1>Auswertung &amp; Export</h1><p class="unter">Belege herunterladen und sichern</p></div></div>
      <Unterreiter eintraege={[['/euer', 'EÜR'], ['/archiv', 'Archiv & Export']]} />

      <div class="karte">
        <h2>Zeitraum wählen</h2>
        <div class="zeitraum-wahl">
          <select value={String(jahr)} onChange={(e) => setJahr(Number((e.target as HTMLSelectElement).value))} style="width:auto">{jahre.map((j) => <option value={String(j)}>{j}</option>)}</select>
          <div class="ziel-wahl" style="margin:0">
            {[1, 2, 3, 4].map((q) => <button type="button" class={teil === q ? 'aktiv' : ''} onClick={() => setTeil(q)}>Q{q}</button>)}
            <button type="button" class={teil === 0 ? 'aktiv' : ''} onClick={() => setTeil(0)}>Ganzes Jahr</button>
          </div>
        </div>
        <p class="hilfe" style="margin:10px 0 0">{z.titel}: {z.von.split('-').reverse().join('.')} – {z.bis.split('-').reverse().join('.')}. Enthalten: Rechnungen (PDF + XRechnung), Angebote, Mahnungen, Ausgaben-Belege, Eingangsrechnungen sowie Einnahmen-Ausgaben-Übersicht und Rechnungsausgangsbuch als CSV (für Excel und Steuerberater).</p>
        <div class="leiste" style="margin-top:14px">
          <button class="knopf" onClick={async () => {
            const d = await paketLaden();
            if (d) herunterladen(zippen(d), `${name} ${z.titel}.zip`, 'application/zip');
          }}><Icon n="download" groesse={17} /> {teil ? `${z.titel} herunterladen` : `Ganzes Jahr ${jahr} herunterladen`}</button>
          {daten.drive && <button class="knopf zweit" onClick={async () => {
            const d = await paketLaden();
            if (!d) return;
            const r = await aktion(`Sichere ${Object.keys(d).length} Dateien in Google Drive …`, () => inDriveSichern(daten.drive!, `${fd.firma.name}/${z.ordner}`, d));
            if (r) {
              await aktion('', () => daten.sicherungVermerken({ zeitraum: z.ordner, titel: z.titel, zeit: new Date().toISOString(), von: daten.person || daten.benutzer, neu: r.neu, vorhanden: r.vorhanden }));
              melde('ok', `${z.titel} in Google Drive gesichert: ${r.neu} neue Datei(en)${r.vorhanden ? `, ${r.vorhanden} waren schon da` : ''}.`);
            }
          }}><Icon n="archiv" groesse={17} /> In Google Drive sichern</button>}
        </div>
      </div>

      <div class="karte">
        <div class="leiste" style="margin-bottom:6px"><h2 style="margin:0">Google Drive</h2>
          {daten.drive && !einrichten && <div class="rechts"><button class="knopf text" onClick={() => setEinrichten(true)}>Einstellungen</button></div>}</div>
        {daten.drive && !einrichten ? (
          <>
            <p class="hilfe" style="margin:0 0 10px">Verbunden. Gesichert wird in euer Google Drive in den Ordner <b>„Finanzen Cani &amp; Dani – Sicherung / {fd.firma.name} / Jahr / Quartal“</b>. Schon vorhandene Dateien werden nicht doppelt angelegt – ihr könnt also jederzeit erneut sichern.</p>
            {fd.sicherungen.length > 0 ? (
              <table class="liste"><tr><th>Zeitraum</th><th>Gesichert am</th><th>Von</th><th class="r">Neue Dateien</th></tr>
                {fd.sicherungen.slice(0, 12).map((x) => <tr><td class="fett">{x.titel}</td><td>{new Date(x.zeit).toLocaleString('de-DE')}</td><td>{x.von}</td><td class="r">{x.neu}</td></tr>)}
              </table>
            ) : <p class="grau" style="margin:0">Noch keine Sicherung – oben Zeitraum wählen und „In Google Drive sichern“.</p>}
          </>
        ) : !einrichten ? (
          <div class="leiste" style="margin:0;align-items:center">
            <p class="grau" style="margin:0;flex:1;min-width:220px">Optional: Quartale mit einem Klick in euer eigenes Google Drive sichern. Einmal einrichten, ca. 5 Minuten.</p>
            <button class="knopf zweit" onClick={() => setEinrichten(true)}>Einrichten</button>
          </div>
        ) : (
          <>
            <p style="margin-top:0">Einmal einrichten (ca. 5 Minuten), danach sichert ihr jedes Quartal oder Jahr mit einem Klick in euer eigenes Google Drive. Kostenlos, und nur ihr habt Zugriff.</p>
            <ol class="anleitung-liste">
              <li>Öffne <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com → Neues Projekt</a> (mit eurem Google-Konto angemeldet).</li>
              <li>Den vorhandenen Text im Editor löschen und diesen Code einfügen: <button type="button" class="knopf zweit klein-knopf" onClick={async () => { await navigator.clipboard.writeText(APPS_SCRIPT); melde('ok', 'Code kopiert.'); }}>Code kopieren</button> · oben links Projektname z. B. „Finanzen Sicherung“ · Speichern (Disketten-Symbol).</li>
              <li>Links auf das Zahnrad <b>„Projekteinstellungen“</b> → ganz unten <b>„Skripteigenschaft hinzufügen“</b>: Eigenschaft <code>SCHLUESSEL</code>, Wert: <code>{driveKey || '…'}</code> <button type="button" class="knopf zweit klein-knopf" onClick={async () => { const k = driveKey || zufallsSchluessel(); setDriveKey(k); await navigator.clipboard.writeText(k); melde('ok', 'Schlüssel kopiert.'); }}>{driveKey ? 'Schlüssel kopieren' : 'Schlüssel erzeugen & kopieren'}</button> → Speichern.</li>
              <li>Oben rechts <b>„Bereitstellen“ → „Neue Bereitstellung“</b> → beim Zahnrad <b>„Web-App“</b> wählen · Ausführen als: <b>Ich</b> · Zugriff: <b>Jeder</b> → „Bereitstellen“ → Google fragt nach Berechtigungen: <b>Zugriff erlauben</b> (bei „App nicht verifiziert“: „Erweitert“ → „Zu Finanzen Sicherung wechseln“ – es ist euer eigenes Skript).</li>
              <li>Die angezeigte <b>Web-App-URL</b> (endet auf <code>/exec</code>) kopieren und hier einfügen:</li>
            </ol>
            <div class="raster">
              <Feld label="Web-App-URL" wert={driveUrl} setze={(v) => setDriveUrl(v.trim())} breite={4} platzhalter="https://script.google.com/macros/s/…/exec" />
              <Feld label="Schlüssel" wert={driveKey} setze={(v) => setDriveKey(v.trim())} breite={2} />
            </div>
            <div class="leiste" style="margin-top:12px">
              <button class="knopf" disabled={!driveUrl || !driveKey} onClick={async () => {
                const ordner = await aktion('Teste Verbindung …', () => driveTesten({ url: driveUrl, schluessel: driveKey }));
                if (!ordner) return;
                if (await aktion('Speichere …', async () => { await daten.driveSpeichern({ url: driveUrl, schluessel: driveKey }); return true; })) {
                  melde('ok', `Verbunden – in eurem Google Drive gibt es jetzt den Ordner „${ordner}“.`); setEinrichten(false);
                }
              }}>Verbindung testen &amp; speichern</button>
              <button class="knopf text" onClick={() => setEinrichten(false)}>Abbrechen</button>
              {daten.drive && <button class="knopf text" onClick={async () => { if (confirm('Google-Drive-Verbindung entfernen? Bereits gesicherte Dateien bleiben in Drive.')) { await aktion('Entferne …', () => daten.driveSpeichern(null)); setDriveUrl(''); setDriveKey(''); } }}>Verbindung entfernen</button>}
            </div>
          </>
        )}
      </div>

      <details class="karte mehr-details">
        <summary><h2 style="margin:0">Komplett-Export &amp; Änderungsprotokoll</h2><span class="grau klein">für Betriebsprüfung oder Steuerberater</span></summary>
        <h2>Komplett-Export</h2>
        <p>Lädt <b>alle</b> Daten dieser Firma als ZIP herunter: jede ausgestellte Rechnung als ZUGFeRD-PDF, XRechnung und JSON, dazu Kunden, Firmendaten und ein
          Rechnungsausgangsbuch (CSV für Excel oder eine Prüfung) – z. B. für eine Betriebsprüfung.</p>
        <p class="hilfe">Alles liegt zusätzlich versioniert im privaten GitHub-Repository. Rechnungen müssen 8 Jahre aufbewahrt werden.</p>
        <button class="knopf zweit" onClick={exportieren}>Komplett-Export herunterladen</button>
        <h2>Änderungsprotokoll</h2>
        <p class="hilfe">Jede Änderung ist ein Eintrag in der Git-Historie des Daten-Repositorys – mit Zeitpunkt und Person. Ausgestellte Rechnungen werden nie
          überschrieben; Korrekturen laufen ausschließlich über Stornorechnungen.</p>
        {!verlauf ? <p class="grau">Lade …</p> : (
          <table class="liste">
            <tr><th>Zeit</th><th>Wer</th><th>Was</th></tr>
            {verlauf.map((c) => (
              <tr><td class="klein">{new Date(c.datum).toLocaleString('de-DE')}</td><td class="klein">{c.autor}</td>
                <td class="klein">{c.nachricht} <a class="grau" href={`https://github.com/${daten.gh.v.owner}/${daten.gh.v.repo}/commit/${c.sha}`} target="_blank" rel="noopener">{c.sha.slice(0, 7)}</a></td></tr>
            ))}
          </table>
        )}
      </details>
    </>
  );
}
