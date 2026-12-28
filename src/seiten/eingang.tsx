import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import { heute, type EingangEintrag } from '../speicher/daten';
import { herunterladen, Unterreiter } from '../ui';
import { liesXml, xmlAusPdf, type GeleseneRechnung } from '../kern/lesen';
import { einheitText } from '../kern/typen';
import { datum } from '../ui';

const zahl = (s?: string) => (s ? Number(s).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');

export function Eingang() {
  const { aktion, daten, melde } = useApp();
  const fd = daten.aktiv!;
  const [ueber, setUeber] = useState(false);
  const [r, setR] = useState<{ datei: string; bytes: Uint8Array; daten: GeleseneRechnung }>();
  const [fehler, setFehler] = useState<string>();

  async function lesen(datei: File) {
    setFehler(undefined);
    setR(undefined);
    await aktion('Lese E-Rechnung …', async () => {
      const bytes = new Uint8Array(await datei.arrayBuffer());
      let xml: string;
      if (/\.pdf$/i.test(datei.name) || (bytes[0] === 0x25 && bytes[1] === 0x50)) {
        const x = await xmlAusPdf(bytes);
        if (!x) { setFehler('Dieses PDF enthält keine E-Rechnung (kein eingebettetes XML), es ist eine „sonstige Rechnung“. Erfasse sie einfach unter Ausgaben mit dem PDF als Beleg – die Vorsteuer bleibt abziehbar, wenn alle Pflichtangaben drinstehen.'); return; }
        xml = x.xml;
      } else xml = new TextDecoder().decode(bytes);
      let gelesen: GeleseneRechnung;
      if (/CrossIndustryDocument/.test(xml.slice(0, 2000))) { setFehler('Das ist eine ZUGFeRD-Rechnung im alten Format 1.0. Sie gilt nicht als E-Rechnung, sondern als „sonstige Rechnung“. Erfasse sie unter Ausgaben mit der Datei als Beleg und bitte den Lieferanten künftig um ZUGFeRD ab 2.0 oder XRechnung.'); return; }
      try { gelesen = liesXml(xml); } catch (e) { setFehler((e as Error).message); return; }
      setR({ datei: datei.name, bytes, daten: gelesen });
    });
  }

  async function ablegen() {
    if (!r) return;
    const d = r.daten;
    const e = await aktion('Lege Eingangsrechnung im Archiv ab …', () => daten.eingangAblegen({ name: r.datei, bytes: r.bytes }, {
      nummer: d.nummer || 'ohne-Nummer', absender: d.verkaeufer.name || 'unbekannt', datum: d.datum || heute(),
      betrag: d.zahlbar || d.brutto, waehrung: d.waehrung || 'EUR', faellig: d.faellig,
    }));
    if (e) { melde('ok', 'Eingangsrechnung im Original archiviert. GitHub prüft sie jetzt automatisch mit dem KoSIT-Validator.'); setR(undefined); }
  }

  const d = r?.daten;
  return (
    <>
      <div class="kopfzeile"><div><h1>Ausgaben & Belege</h1><p class="unter">Erhaltene E-Rechnungen lesen, prüfen und im Original archivieren</p></div></div>
      <Unterreiter eintraege={[['/ausgaben', 'Ausgaben'], ['/eingang', 'E-Rechnungen empfangen', fd.eingang.length]]} />
      <label class={`ablage ${ueber ? 'ueber' : ''}`} style="display:block"
        onDragOver={(e) => { e.preventDefault(); setUeber(true); }} onDragLeave={() => setUeber(false)}
        onDrop={(e) => { e.preventDefault(); setUeber(false); const f = e.dataTransfer?.files[0]; if (f) lesen(f); }}>
        <b>Datei hierher ziehen</b> oder klicken zum Auswählen<br /><span class="klein">XRechnung (.xml) · ZUGFeRD / Factur-X (.pdf)</span>
        <input type="file" accept=".xml,.pdf" style="display:none" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) lesen(f); }} />
      </label>
      {fehler && <div class="meldung fehler" style="margin-top:16px">{fehler}</div>}
      {d && (
        <>
          <div class="leiste" style="margin-top:18px">
            <button class="knopf gross" onClick={ablegen}>Im Archiv ablegen &amp; offiziell prüfen</button>
            <button class="knopf zweit" onClick={() => setR(undefined)}>Verwerfen</button>
          </div>
          <div class="karte">
            <div class="leiste"><h2 style="margin:0">{d.typ} {d.nummer}</h2><span class="grau klein">{r!.datei} · {d.syntax}</span></div>
            <div class="zwei">
              <div><div class="hilfe">Von</div><b>{d.verkaeufer.name}</b>{d.verkaeufer.anschrift.map((z) => <div>{z}</div>)}
                <div class="klein grau">{[d.verkaeufer.ustIdNr && `USt-IdNr. ${d.verkaeufer.ustIdNr}`, d.verkaeufer.steuernummer && `St.-Nr. ${d.verkaeufer.steuernummer}`, d.verkaeufer.email, d.verkaeufer.telefon].filter(Boolean).join(' · ')}</div></div>
              <div><div class="hilfe">An</div><b>{d.kaeufer.name}</b>{d.kaeufer.anschrift.map((z) => <div>{z}</div>)}
                {d.kaeuferReferenz && <div class="klein grau">Referenz: {d.kaeuferReferenz}</div>}</div>
            </div>
            <dl class="daten" style="margin-top:16px">
              <dt>Rechnungsdatum</dt><dd>{datum(d.datum)}</dd>
              {d.leistung && <><dt>Leistung</dt><dd>{d.leistung.split(' – ').map(datum).join(' – ')}</dd></>}
              {d.faellig && <><dt>Fällig am</dt><dd>{datum(d.faellig)}</dd></>}
            </dl>
            <table class="liste" style="margin-top:16px">
              <tr><th>Bezeichnung</th><th class="r">Menge</th><th class="r">Einzelpreis</th><th class="r">USt.</th><th class="r">Netto</th></tr>
              {d.positionen.map((p) => (
                <tr><td>{p.name}{p.beschreibung && <div class="klein grau">{p.beschreibung}</div>}</td>
                  <td class="r">{p.menge.replace('.', ',')} {einheitText(p.einheit)}</td><td class="r">{zahl(p.preis)}</td>
                  <td class="r">{p.ust ? `${p.ust} %` : ''}</td><td class="r">{zahl(p.netto)}</td></tr>
              ))}
            </table>
            <div class="summen">
              <div><span>Netto</span><span>{zahl(d.netto)} {d.waehrung}</span></div>
              {d.steuern.map((s) => <div class="grau"><span>{s.kategorie} {s.satz} % auf {zahl(s.basis)}{s.grund ? ` (${s.grund})` : ''}</span><span>{zahl(s.betrag)}</span></div>)}
              <div class="gesamt"><span>Zu zahlen</span><span>{zahl(d.zahlbar)} {d.waehrung}</span></div>
            </div>
            <dl class="daten" style="margin-top:16px">
              {d.iban && <><dt>IBAN</dt><dd>{d.iban.replace(/(.{4})/g, '$1 ')}{d.bic ? ` · BIC ${d.bic}` : ''}</dd></>}
              {d.verwendungszweck && <><dt>Verwendungszweck</dt><dd>{d.verwendungszweck}</dd></>}
              {d.zahlungsbedingungen && <><dt>Zahlungsbedingungen</dt><dd>{d.zahlungsbedingungen}</dd></>}
              {d.notizen.length > 0 && <><dt>Hinweise</dt><dd>{d.notizen.map((n) => <div>{n}</div>)}</dd></>}
              <dt>Spezifikation</dt><dd class="klein grau">{d.spezifikation}</dd>
            </dl>
          </div>
        </>
      )}
      <EingangListe liste={fd.eingang} />
    </>
  );
}

function EingangListe({ liste }: { liste: EingangEintrag[] }) {
  const { daten, aktion, version } = useApp();
  const [status, setStatus] = useState<Record<string, string>>({});
  useEffect(() => {
    let weg = false;
    Promise.all(liste.filter((e) => e.commit).map(async (e) => [e.id, await daten.gh.pruefStatus(e.commit!)] as const))
      .then((x) => !weg && setStatus(Object.fromEntries(x)));
    return () => { weg = true; };
  }, [version, liste.length]);
  if (!liste.length) return null;
  const gebucht = new Set((daten.aktiv?.betrieb ?? []).filter((b) => !b.korrigiertDurch).map((b) => b.beleg));
  const zeichen: Record<string, any> = {
    ok: <span class="status ok"><Icon n="haken" groesse={15} /> gültig</span>, fehler: <span class="status fehler"><Icon n="kreuz" groesse={15} /> fehlerhaft</span>,
    laeuft: <span class="grau">läuft …</span>, unbekannt: <span class="grau">–</span>,
  };
  return (
    <>
      <h2>Archivierte Eingangsrechnungen</h2>
      <table class="liste">
        <tr><th>Datum</th><th>Absender</th><th>Nummer</th><th class="r">Betrag</th><th>Prüfung</th><th>Bezahlt</th><th></th></tr>
        {liste.map((e) => (
          <tr>
            <td>{datum(e.datum)}</td><td>{e.absender}</td><td>{e.nummer}</td><td class="r">{zahl(e.betrag)} {e.waehrung}</td>
            <td class="klein">{zeichen[status[e.id] ?? 'unbekannt']}</td>
            <td class="klein">{e.bezahltAm ? <a title="zurücksetzen" onClick={() => aktion('Speichere …', () => daten.eingangBezahlt(e.id, null))}>{datum(e.bezahltAm)}</a>
              : <a onClick={() => aktion('Speichere …', () => daten.eingangBezahlt(e.id, heute()))}>heute bezahlt</a>}</td>
            <td class="r klein" style="white-space:nowrap"><a onClick={() => aktion('Lade …', async () => herunterladen(await daten.dateiBytes(e.pfad), e.originalName, e.pfad.endsWith('.pdf') ? 'application/pdf' : 'application/xml'))}>Original</a> ·{' '}
              {gebucht.has(e.pfad) ? <span class="grau" title="Diese Rechnung ist bereits als Ausgabe gebucht">als Ausgabe gebucht</span>
                : <a href={`#/ausgaben?neu=1&eingang=${e.id}&text=${encodeURIComponent(`${e.absender} ${e.nummer}`)}&betrag=${encodeURIComponent(e.betrag.replace('.', ','))}&datum=${e.bezahltAm ?? heute()}&quelle=${encodeURIComponent(`E-Rechnung ${e.nummer} von ${e.absender}`)}${status[e.id] === 'fehler' ? '&pruefung=fehler' : ''}`}>als Ausgabe</a>}</td>
          </tr>
        ))}
      </table>
    </>
  );
}
