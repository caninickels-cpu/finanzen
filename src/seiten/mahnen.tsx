import { kundeFuer } from '../speicher/daten';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import { euro, euroZuCent } from '../kern/betraege';
import { MAHNSTUFEN, mahnEinstellungen, naechsteStufe } from '../kern/mahnung';
import { PdfFenster } from '../pdfvorschau';
import { heute } from '../speicher/daten';
import type { IndexEintrag } from '../speicher/daten';
import { datum } from '../ui';
import { MailSenden } from './mail';

/** Zahlungserinnerung / Mahnung zu einer offenen Rechnung. */
export function MahnKarte({ e }: { e: IndexEintrag }) {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const me = mahnEinstellungen(fd.firma);
  const bisher = e.mahnungen ?? [];
  const vorschlag = naechsteStufe(e, heute()) ?? Math.min(3, bisher.length ? bisher[bisher.length - 1].stufe + 1 : 0);
  const [offen, setOffen] = useState(new URLSearchParams(location.hash.split('?')[1] ?? '').has('mahnen'));
  const [stufe, setStufe] = useState(vorschlag);
  const [frist, setFrist] = useState(String(me.fristTage));
  const [gebuehr, setGebuehr] = useState(euro(me.gebuehrenCent[vorschlag], false));
  const [text, setText] = useState(me.texte[vorschlag]);
  const [schluss, setSchluss] = useState(me.schluss);
  const [pdf, setPdf] = useState<{ bytes: Uint8Array; name: string }>();
  const [neu, setNeu] = useState<string>();
  const kunde = kundeFuer(e, fd.kunden);
  useEffect(() => { if (offen) document.getElementById('mahnen')?.scrollIntoView({ behavior: 'smooth' }); }, []);

  if (e.art !== 'rechnung' || e.status !== 'ausgestellt') return null;
  if (e.bezahltAm && !bisher.length) return null;
  const waehleStufe = (s: number) => { setStufe(s); setText(me.texte[s]); setGebuehr(euro(me.gebuehrenCent[s], false)); };
  const optionen = () => ({ stufe, fristTage: Math.max(1, Number(frist) || 7), gebuehrCent: euroZuCent(gebuehr || '0'), text, schluss });
  const letzte = bisher[bisher.length - 1];

  return (
    <div class="karte" id="mahnen">
      <div class="leiste" style="margin-bottom:8px">
        <h2 style="margin:0">Zahlungserinnerung & Mahnung</h2>
        {!offen && !e.bezahltAm && <div class="rechts"><button class="knopf" onClick={() => setOffen(true)}><Icon n="mail" groesse={17} /> {MAHNSTUFEN[vorschlag]} erstellen</button></div>}
      </div>
      {!bisher.length && !offen && <p class="hilfe" style="margin:0">{e.faelligAm && e.faelligAm < heute() ? `Seit ${datum(e.faelligAm)} überfällig.` : `Noch nicht überfällig${e.faelligAm ? ` (ab ${datum(e.faelligAm)})` : ''}.`} Hier erstellst du bei Bedarf eine Zahlungserinnerung und danach Mahnungen.</p>}
      {bisher.length > 0 && (
        <table class="liste" style="margin-bottom:12px">
          <tr><th>Stufe</th><th>Datum</th><th>Zahlbar bis</th><th class="r">Gebühr</th><th /></tr>
          {bisher.map((m) => (
            <tr><td class="fett">{MAHNSTUFEN[m.stufe]}</td><td>{datum(m.datum)}</td><td>{datum(m.frist)}{m.frist < heute() && !e.bezahltAm ? <span class="badge b-ueberfaellig" style="margin-left:8px">abgelaufen</span> : null}</td>
              <td class="r">{m.gebuehrCent ? euro(m.gebuehrCent) : '–'}</td>
              <td class="r"><button class="knopf zweit klein-knopf" onClick={() => aktion('Lade …', async () => setPdf({ bytes: await daten.dateiPdf(`${m.pfad}.pdf`), name: `${MAHNSTUFEN[m.stufe]} ${e.nummer}.pdf` }))}><Icon n="auge" groesse={15} /> Ansehen</button></td></tr>
          ))}
        </table>
      )}
      {offen && !e.bezahltAm && (
        <div class="mahn-form">
          <div class="feld"><label>Stufe</label>
            <div class="ziel-wahl">{MAHNSTUFEN.map((t, i) => <button type="button" class={stufe === i ? 'aktiv' : ''} onClick={() => waehleStufe(i)}>{t}</button>)}</div></div>
          <div class="raster">
            <div class="feld s2"><label>Neue Zahlungsfrist (Tage)</label><input type="number" min={1} value={frist} onInput={(x) => setFrist((x.target as HTMLInputElement).value)} /></div>
            <div class="feld s2"><label>Mahngebühr (€)</label><input type="text" inputMode="decimal" value={gebuehr} onInput={(x) => setGebuehr((x.target as HTMLInputElement).value)} /></div>
            <div class="s2 hilfe" style="align-self:end">Nur tatsächliche Kosten (Porto, Material) sind erlaubt – für die erste Erinnerung üblicherweise keine.</div>
            <div class="feld s6"><label>Text</label><textarea rows={7} value={text} onInput={(x) => setText((x.target as HTMLTextAreaElement).value)} /></div>
            <div class="feld s6"><label>Schluss</label><textarea rows={2} value={schluss} onInput={(x) => setSchluss((x.target as HTMLTextAreaElement).value)} />
              <span class="hilfe">Platzhalter: {'{frist}'} neue Frist · {'{offen}'} offener Betrag · {'{gebuehr}'} Gebühr · {'{nummer}'} · {'{rechnungsdatum}'} · {'{kunde}'} · {'{inhaber}'}</span></div>
          </div>
          <div class="leiste" style="margin-top:12px">
            <button class="knopf zweit" onClick={() => aktion('Erzeuge Vorschau …', async () => setPdf({ bytes: await daten.mahnungVorschau(e.nummer, optionen()), name: 'Vorschau.pdf' }))}><Icon n="auge" groesse={17} /> Vorschau</button>
            <button class="knopf" onClick={async () => {
              const m = await aktion(`Erstelle ${MAHNSTUFEN[stufe]} …`, () => daten.mahnungErstellen(e.nummer, optionen()));
              if (m) { melde('ok', `${MAHNSTUFEN[stufe]} erstellt und abgelegt.`); setOffen(false); setNeu(m.pfad); }
            }}>{MAHNSTUFEN[stufe]} erstellen</button>
            <button class="knopf text" onClick={() => setOffen(false)}>Abbrechen</button>
          </div>
        </div>
      )}
      {(neu || letzte) && !e.bezahltAm && !offen && (() => {
        const m = bisher.find((x) => x.pfad === neu) ?? letzte!;
        return (
          <details class="mehr" open={!!neu} style="margin-top:10px">
            <summary>{MAHNSTUFEN[m.stufe]} per E-Mail senden</summary>
            <MailSenden kennung={e.nummer} an={kunde?.email} verlaufFilter={(b) => b.includes(MAHNSTUFEN[m.stufe])}
              anhaenge={[{ pfad: `${m.pfad}.pdf`, name: `${MAHNSTUFEN[m.stufe]} ${e.nummer}.pdf` }, { pfad: `${e.pfad}.pdf`, name: `${e.nummer}.pdf` }]}
              betreffStart={`${MAHNSTUFEN[m.stufe]}: Rechnung ${e.nummer}`}
              textStart={`Sehr geehrte Damen und Herren,\n\nim Anhang erhalten Sie unsere ${MAHNSTUFEN[m.stufe]} zur Rechnung ${e.nummer} vom ${datum(e.datum)} sowie die Rechnung selbst.\n\nMit freundlichen Grüßen\n${fd.firma.inhaber || fd.firma.name}`} />
          </details>
        );
      })()}
      {pdf && <PdfFenster bytes={pdf.bytes} dateiname={pdf.name} schliessen={() => setPdf(undefined)} />}
    </div>
  );
}
