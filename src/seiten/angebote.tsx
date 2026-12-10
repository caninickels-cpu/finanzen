import { kundeFuer } from '../speicher/daten';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import { euro, summen } from '../kern/betraege';
import type { Rechnung } from '../kern/typen';
import { PdfVorschau } from '../pdfvorschau';
import { heute, neueId } from '../speicher/daten';
import { datum, herunterladen } from '../ui';
import { MailSenden } from './mail';
import { RechnungEditor } from './rechnung_editor';

function AngebotBadge({ a }: { a: Rechnung }) {
  if (a.status === 'entwurf') return <span class="badge b-entwurf">Entwurf</span>;
  if (a.angebotStatus === 'angenommen') return <span class="badge b-bezahlt">angenommen{a.rechnungId ? ' · berechnet' : ''}</span>;
  if (a.angebotStatus === 'abgelehnt') return <span class="badge b-storniert">abgelehnt</span>;
  if (a.gueltigBis && a.gueltigBis < heute()) return <span class="badge b-storno">abgelaufen</span>;
  return <span class="badge b-offen">offen</span>;
}

export function AngeboteListe() {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const [filter, setFilter] = useState<'alle' | 'offen' | 'entwurf' | 'angenommen' | 'abgelehnt'>('alle');
  const name = (a: Rechnung) => kundeFuer(a, fd.kunden)?.name ?? '—';
  const liste = fd.angebote.filter((a) => filter === 'alle' || (filter === 'entwurf' ? a.status === 'entwurf' : filter === 'offen' ? a.status !== 'entwurf' && !a.angebotStatus?.startsWith('a') || a.angebotStatus === 'offen' : a.angebotStatus === filter));
  const offen = fd.angebote.filter((a) => a.status !== 'entwurf' && a.angebotStatus === 'offen');
  return (
    <>
      <div class="kopfzeile">
        <div><h1>Angebote</h1><p class="unter">{offen.length} offen · {euro(offen.reduce((s, a) => s + summen(a, fd.firma.kleinunternehmer).nettoCent, 0))} netto</p></div>
        <div class="rechts"><a class="knopf gross" href="#/angebote/entwurf"><Icon n="plus" groesse={18} /> Neues Angebot</a></div>
      </div>
      <div class="leiste">
        <div class="segment">
          {(['alle', 'offen', 'entwurf', 'angenommen', 'abgelehnt'] as const).map((f) => <a class={filter === f ? 'aktiv' : ''} onClick={() => setFilter(f)}>{{ alle: 'Alle', offen: 'Offen', entwurf: 'Entwürfe', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt' }[f]}</a>)}
        </div>
      </div>
      {!liste.length ? <div class="karte leer"><div class="gross">Noch keine Angebote</div><p>Mit „Neues Angebot“ legst du los – später wird daraus mit einem Klick die Rechnung.</p></div> : (
        <table class="liste handykarten">
          <tr><th>Nummer</th><th>Datum</th><th>Kunde</th><th>Gültig bis</th><th>Status</th><th class="r">Netto</th></tr>
          {liste.map((a) => (
            <tr class="klick" onClick={() => gehe(a.status === 'entwurf' ? `/angebote/entwurf/${a.id}` : `/angebote/${a.id}`)}>
              <td class="fett hk-titel">{a.nummer ?? 'Entwurf'}</td><td class="hk-datum">{datum(a.datum)}</td><td class="hk-neben">{name(a)}</td><td class="hk-weg">{datum(a.gueltigBis)}</td><td class="hk-status"><AngebotBadge a={a} /></td>
              <td class="r hk-betrag">{euro(summen(a, fd.firma.kleinunternehmer).nettoCent)}</td>
            </tr>
          ))}
        </table>
      )}
    </>
  );
}

export function AngebotAnsicht({ id }: { id: string }) {
  const { daten, aktion, gehe, melde, version } = useApp();
  const fd = daten.aktiv!;
  const a = fd.angebote.find((x) => x.id === id);
  const [pdf, setPdf] = useState<Uint8Array>();
  useEffect(() => {
    if (a?.nummer) daten.angebotPdf(a).then(setPdf).catch((e) => melde('fehler', e.message));
  }, [id, version]);
  if (!a) return <div class="karte leer">Angebot nicht gefunden.</div>;
  if (a.status === 'entwurf') return <RechnungEditor id={a.id} angebot />;
  const kunde = kundeFuer(a, fd.kunden);
  const s = summen(a, fd.firma.kleinunternehmer);
  const pfad = `firmen/${fd.firma.id}/angebote/${a.datum.slice(0, 4)}/${a.nummer}.pdf`;
  const rechnung = a.rechnungId ? fd.entwuerfe.find((r) => r.id === a.rechnungId) : undefined;
  const rechnungFertig = a.rechnungId ? fd.index.rechnungen.find((r) => r.nummer === a.rechnungNummer) : undefined;
  const status = async (st: 'offen' | 'angenommen' | 'abgelehnt') => aktion('Speichere …', () => daten.angebotSpeichern({ ...a, angebotStatus: st }));

  return (
    <>
      <div class="leiste">
        <h1 style="margin:0">Angebot {a.nummer}</h1>
        <AngebotBadge a={a} />
      </div>
      <div class="zwei">
        <div class="karte">
          <dl class="daten">
            <dt>Kunde</dt><dd><b>{kunde?.name ?? '—'}</b></dd>
            <dt>Angebotsdatum</dt><dd>{datum(a.datum)}</dd>
            {a.gueltigBis && <><dt>Gültig bis</dt><dd>{datum(a.gueltigBis)}</dd></>}
            <dt>Betrag</dt><dd><b>{euro(s.bruttoCent)}</b> <span class="grau klein">(netto {euro(s.nettoCent)})</span></dd>
            {a.betreff && <><dt>Betreff</dt><dd>{a.betreff}</dd></>}
          </dl>
        </div>
        <div class="karte">
          <div style="display:flex;flex-direction:column;gap:10px">
            {!a.rechnungId ? (
              <button class="knopf" onClick={async () => {
                const rid = await aktion('Erstelle Rechnungsentwurf …', () => daten.angebotZuRechnung(a));
                if (rid) { melde('ok', 'Rechnungsentwurf aus dem Angebot erstellt – bitte prüfen und ausstellen.'); gehe(`/rechnungen/entwurf/${rid}`); }
              }}><Icon n="rechnung" groesse={18} /> In Rechnung umwandeln</button>
            ) : rechnung ? (
              <a class="knopf" href={`#/rechnungen/entwurf/${rechnung.id}`}><Icon n="rechnung" groesse={18} /> Zum Rechnungsentwurf</a>
            ) : rechnungFertig ? (
              <a class="knopf zweit" href={`#/rechnungen/${rechnungFertig.nummer}`}>Rechnung {rechnungFertig.nummer} ansehen</a>
            ) : <span class="hilfe">Rechnung wurde bereits erstellt.</span>}
            <button class="knopf zweit" disabled={!pdf} onClick={() => pdf && herunterladen(pdf, `${a.nummer}.pdf`, 'application/pdf')}><Icon n="download" groesse={17} /> PDF herunterladen</button>
            <button class="knopf zweit" onClick={async () => {
              const kopie: Rechnung = { ...structuredClone(a), id: neueId(), nummer: undefined, status: 'entwurf', datum: heute(), angebotStatus: undefined, rechnungId: undefined, ausgestelltAm: undefined };
              if (await aktion('Kopiere …', async () => { await daten.angebotSpeichern(kopie); return true; })) gehe(`/angebote/entwurf/${kopie.id}`);
            }}>Als neues Angebot kopieren</button>
            {!a.rechnungId && (
              <div class="leiste" style="margin:4px 0 0">
                <button class={`knopf ${a.angebotStatus === 'angenommen' ? '' : 'zweit'}`} style="flex:1" onClick={() => status('angenommen')}>Angenommen</button>
                <button class={`knopf ${a.angebotStatus === 'abgelehnt' ? 'gefahr' : 'zweit'}`} style="flex:1" onClick={() => status('abgelehnt')}>Abgelehnt</button>
                {a.angebotStatus !== 'offen' && <button class="knopf text" onClick={() => status('offen')}>wieder offen</button>}
              </div>
            )}
          </div>
        </div>
      </div>
      <div class="karte">
        <h2>Per E-Mail senden</h2>
        <MailSenden kennung={a.nummer!} an={kunde?.email} anhaenge={[{ pfad, name: `Angebot ${a.nummer}.pdf` }]}
          betreffStart={`Angebot ${a.nummer}${a.betreff ? ` – ${a.betreff}` : ''}`}
          textStart={`Sehr geehrte Damen und Herren,\n\nvielen Dank für Ihre Anfrage. Im Anhang erhalten Sie unser Angebot ${a.nummer}${a.gueltigBis ? ` (gültig bis ${datum(a.gueltigBis)})` : ''}.\n\nWir freuen uns auf Ihre Rückmeldung.\n\nMit freundlichen Grüßen\n${fd.firma.inhaber || fd.firma.name}`} />
      </div>
      {pdf && <PdfVorschau bytes={pdf} dateiname={`${a.nummer}.pdf`} />}
    </>
  );
}
