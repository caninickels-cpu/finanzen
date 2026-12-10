import { useEffect, useState } from 'preact/hooks';
import { zipSync } from 'fflate';
import { useApp } from '../app';
import { euro } from '../kern/betraege';
import { heute } from '../speicher/daten';
import { herunterladen } from '../ui';

export function Archiv() {
  const { daten, aktion, version } = useApp();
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
      const zip = zipSync(dateien, { level: 6 });
      herunterladen(zip, `Rechnungen ${fd.firma.name.replace(/[^\p{L}\p{N} _.-]/gu, '')} ${heute()}.zip`, 'application/zip');
    });
  }

  return (
    <>
      <div class="kopfzeile"><div><h1>Archiv &amp; Export</h1><p class="unter">Sicherung, Steuerberater-Export und Änderungsprotokoll</p></div></div>
      <div class="karte">
        <h2>Export</h2>
        <p>Lädt <b>alle</b> Daten dieser Firma als ZIP herunter: jede ausgestellte Rechnung als ZUGFeRD-PDF, XRechnung und JSON, dazu Kunden, Firmendaten und ein
          Rechnungsausgangsbuch (CSV für Excel/Steuerberater).</p>
        <p class="hilfe">Alle Daten liegen zusätzlich versioniert im privaten GitHub-Repository. Ein regelmäßiger Export (z. B. monatlich) auf eine eigene Festplatte
          ist trotzdem sinnvoll – Rechnungen müssen 8 Jahre aufbewahrt werden.</p>
        <button class="knopf" onClick={exportieren}>Export als ZIP herunterladen</button>
      </div>
      <div class="karte">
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
      </div>
    </>
  );
}
