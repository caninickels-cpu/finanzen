import { useState } from 'preact/hooks';
import { useApp } from '../app';
import type { Kunde } from '../kern/typen';
import { LAENDER } from '../kern/typen';
import { pruefeKunde } from '../kern/pruefung';
import { neueId } from '../speicher/daten';
import { Feld, datum, StatusBadge } from '../ui';
import { Icon } from '../icons';
import { euro, summen } from '../kern/betraege';

export function KundenListe() {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const [suche, setSuche] = useState('');
  const q = suche.toLowerCase();
  const liste = fd.kunden.filter((k) => !q || `${k.name} ${k.kundennummer} ${k.ort} ${k.email ?? ''}`.toLowerCase().includes(q));
  const stat = (id: string) => {
    const r = fd.index.rechnungen.filter((x) => x.kundeId === id);
    const umsatz = r.reduce((s, x) => s + x.nettoCent, 0);
    const offen = r.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm).reduce((s, x) => s + x.bruttoCent, 0);
    return { anzahl: r.filter((x) => x.art === 'rechnung').length, umsatz, offen };
  };
  return (
    <>
      <div class="kopfzeile">
        <div><h1>Kunden</h1><p class="unter">{fd.kunden.length} Kunde{fd.kunden.length === 1 ? '' : 'n'}</p></div>
        <div class="rechts"><a class="knopf" href="#/kunden/neu"><Icon n="plus" groesse={18} /> Kunde anlegen</a></div>
      </div>
      {fd.kunden.length === 0 ? (
        <div class="karte leer">
          <div class="gross">Noch keine Kunden</div>
          Lege deinen ersten Kunden an – danach kannst du ihm mit einem Klick eine Rechnung schreiben.<br /><br />
          <a class="knopf" href="#/kunden/neu"><Icon n="plus" groesse={18} /> Ersten Kunden anlegen</a>
        </div>
      ) : (
        <>
          <div class="leiste">
            <div class="suchfeld"><Icon n="suche" groesse={16} /><input type="search" placeholder="Name, Nummer, Ort …" value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} /></div>
          </div>
          <table class="liste handykarten">
            <tr><th>Kunde</th><th>Ort</th><th class="r">Rechnungen</th><th class="r">Umsatz</th><th class="r">Offen</th><th /></tr>
            {liste.map((k) => {
              const s = stat(k.id);
              return (
                <tr class="klick" onClick={() => gehe(`/kunden/${k.id}`)}>
                  <td class="hk-titel"><b>{k.name}</b><div class="klein grau">{k.kundennummer}{k.leitwegId ? ' · Behörde' : k.istUnternehmen ? '' : ' · Privat'}</div></td>
                  <td class="hk-neben">{k.plz} {k.ort}</td>
                  <td class="r zahlen hk-weg">{s.anzahl}</td>
                  <td class="r zahlen hk-weg">{euro(s.umsatz)}</td>
                  <td class="r zahlen hk-betrag">{s.offen ? <span style="color:var(--blau);font-weight:600">{euro(s.offen)}</span> : <span class="grau">–</span>}</td>
                  <td class="pfeil hk-weg"><Icon n="pfeil" groesse={16} /></td>
                </tr>
              );
            })}
            {!liste.length && <tr><td colSpan={6} class="leer">Kein Kunde gefunden.</td></tr>}
          </table>
        </>
      )}
    </>
  );
}

export function KundeAkte({ id }: { id: string }) {
  const { daten, gehe } = useApp();
  const fd = daten.aktiv!;
  const k = fd.kunden.find((x) => x.id === id);
  if (!k) return <div class="karte leer">Kunde nicht gefunden.</div>;
  const r = fd.index.rechnungen.filter((x) => x.kundeId === id);
  const entwuerfe = fd.entwuerfe.filter((x) => x.kundeId === id);
  const umsatz = r.reduce((s, x) => s + x.nettoCent, 0);
  const offene = r.filter((x) => x.art === 'rechnung' && x.status === 'ausgestellt' && !x.bezahltAm);
  return (
    <>
      <a class="klein" href="#/kunden">‹ Alle Kunden</a>
      <div class="kopfzeile" style="margin-top:8px">
        <div><h1>{k.name}</h1><p class="unter">Kundennummer {k.kundennummer}{k.leitwegId ? ' · Behörde' : k.istUnternehmen ? ' · Unternehmen' : ' · Privatkunde'}</p></div>
        <div class="rechts">
          <a class="knopf zweit" href={`#/kunden/${k.id}/bearbeiten`}>Bearbeiten</a>
          <a class="knopf" href={`#/rechnungen/entwurf?kunde=${k.id}`}><Icon n="plus" groesse={18} /> Rechnung schreiben</a>
        </div>
      </div>
      <div class="kacheln" style="grid-template-columns:repeat(3,1fr)">
        <div class="kachel"><div class="lbl">Umsatz gesamt</div><div class="wert">{euro(umsatz)}</div><div class="neben">netto</div></div>
        <div class="kachel"><div class="lbl">Offen</div><div class="wert">{euro(offene.reduce((s, x) => s + x.bruttoCent, 0))}</div><div class="neben">{offene.length} Rechnung{offene.length === 1 ? '' : 'en'}</div></div>
        <div class="kachel"><div class="lbl">Rechnungen</div><div class="wert">{r.filter((x) => x.art === 'rechnung').length}</div><div class="neben">{entwuerfe.length ? `+ ${entwuerfe.length} Entwurf` : 'insgesamt'}</div></div>
      </div>
      <div class="zwei-eins">
        <div>
          <h2 style="margin-top:0">Rechnungen</h2>
          {r.length || entwuerfe.length ? (
            <table class="liste">
              <tr><th>Nummer</th><th>Datum</th><th>Status</th><th class="r">Betrag</th><th /></tr>
              {entwuerfe.map((x) => (
                <tr class="klick" onClick={() => gehe(`/rechnungen/entwurf/${x.id}`)}>
                  <td class="grau">Entwurf</td><td>{datum(x.datum)}</td><td><span class="badge b-entwurf">Entwurf</span></td>
                  <td class="r zahlen">{euro(summen(x, fd.firma.kleinunternehmer).bruttoCent)}</td><td class="pfeil"><Icon n="pfeil" groesse={16} /></td>
                </tr>
              ))}
              {r.map((e) => (
                <tr class="klick" onClick={() => gehe(`/rechnungen/${e.nummer}`)}>
                  <td class="fett">{e.nummer}</td><td>{datum(e.datum)}</td><td><StatusBadge e={e} /></td>
                  <td class="r zahlen">{euro(e.bruttoCent)}</td><td class="pfeil"><Icon n="pfeil" groesse={16} /></td>
                </tr>
              ))}
            </table>
          ) : <div class="karte leer">Noch keine Rechnungen an diesen Kunden.</div>}
        </div>
        <div class="karte">
          <h2>Kontakt</h2>
          <div>{k.name}</div>{k.zusatz && <div>{k.zusatz}</div>}<div>{k.strasse}</div><div>{k.plz} {k.ort}</div>{k.land !== 'DE' && <div>{LAENDER[k.land] ?? k.land}</div>}
          <dl class="daten" style="margin-top:14px;grid-template-columns:90px 1fr">
            {k.email && <><dt>E-Mail</dt><dd><a href={`mailto:${k.email}`}>{k.email}</a></dd></>}
            {k.ustIdNr && <><dt>USt-IdNr.</dt><dd>{k.ustIdNr}</dd></>}
            {k.leitwegId && <><dt>Leitweg-ID</dt><dd>{k.leitwegId}</dd></>}
          </dl>
          {!k.email && !k.leitwegId && <div class="meldung warn" style="margin-top:14px">Für E-Rechnungen fehlt die E-Mail-Adresse. <a href={`#/kunden/${k.id}/bearbeiten`}>Ergänzen</a></div>}
        </div>
      </div>
    </>
  );
}

const LEER: Kunde = { id: '', kundennummer: '', name: '', zusatz: '', strasse: '', plz: '', ort: '', land: 'DE', email: '', ustIdNr: '', leitwegId: '', istUnternehmen: true };

export function KundeFormular({ id }: { id?: string }) {
  const { daten, aktion, gehe, melde } = useApp();
  const vorhanden = id ? daten.aktiv!.kunden.find((k) => k.id === id) : undefined;
  const [k, setK] = useState<Kunde>(vorhanden ? { ...LEER, ...vorhanden } : { ...LEER, id: neueId() });
  const [fehler, setFehler] = useState<string[]>([]);
  const s = (f: keyof Kunde) => (v: string) => setK({ ...k, [f]: v });
  const zurueck = new URLSearchParams(location.hash.split('?')[1] ?? '').get('zurueck');

  async function speichern(e: Event) {
    e.preventDefault();
    const fe = pruefeKunde(k);
    setFehler(fe);
    if (fe.length) return;
    const gespeichert = await aktion('Speichere Kunde …', () => daten.kundeSpeichern({ ...k, land: (k.land || 'DE').toUpperCase() }));
    if (gespeichert) {
      melde('ok', 'Kunde gespeichert.');
      gehe(zurueck ? `${zurueck}?kunde=${gespeichert.id}` : `/kunden/${gespeichert.id}`);
    }
  }

  return (
    <form onSubmit={speichern}>
      <div class="kopfzeile"><div><h1>{vorhanden ? 'Kunde bearbeiten' : 'Neuer Kunde'}</h1><p class="unter">Felder mit * sind Pflicht.</p></div></div>
      {fehler.length > 0 && <div class="meldung fehler">{fehler.join('\n')}</div>}
      <div class="karte"><div class="raster">
        <Feld label="Name / Firma" wert={k.name} setze={s('name')} breite={4} pflicht />
        <Feld label="Kundennummer" wert={k.kundennummer} setze={s('kundennummer')} platzhalter="automatisch" />
        <Feld label="Zusatz (Ansprechpartner, Abteilung)" wert={k.zusatz} setze={s('zusatz')} breite={6} />
        <Feld label="Straße und Hausnr." wert={k.strasse} setze={s('strasse')} breite={3} pflicht />
        <Feld label="PLZ" wert={k.plz} setze={s('plz')} breite={1} pflicht />
        <Feld label="Ort" wert={k.ort} setze={s('ort')} breite={2} pflicht />
        <div class="feld s2"><label>Land</label>
          <select value={(k.land || 'DE').toUpperCase()} onChange={(e) => setK({ ...k, land: (e.target as HTMLSelectElement).value })}>
            {Object.entries(LAENDER).sort((a, b) => (a[0] === 'DE' ? -1 : b[0] === 'DE' ? 1 : a[1].localeCompare(b[1], 'de'))).map(([c, n]) => <option value={c}>{n}</option>)}
            {!LAENDER[(k.land || 'DE').toUpperCase()] && <option value={k.land}>{k.land}</option>}
          </select></div>
        <Feld label="E-Mail für Rechnungen" wert={k.email} setze={s('email')} typ="email" breite={3} hilfe="Pflicht für die E-Rechnung (außer bei Behörden mit Leitweg-ID)" />
        <Feld label="USt-IdNr. des Kunden" wert={k.ustIdNr} setze={s('ustIdNr')} breite={3}
          hilfe={k.land && k.land !== 'DE' ? 'Bei Firmenkunden in der EU Pflicht für Rechnungen ohne deutsche USt. (Reverse Charge)' : undefined} />
        <label class="check s3">
          <input type="checkbox" checked={k.istUnternehmen} onChange={(e) => setK({ ...k, istUnternehmen: (e.target as HTMLInputElement).checked })} />
          <span>Kunde ist ein Unternehmen<br /><span class="hilfe">Bei Unternehmen ist die E-Rechnung Pflicht (B2B).</span></span>
        </label>
        <Feld label="Leitweg-ID (nur Behörden)" wert={k.leitwegId} setze={s('leitwegId')} breite={3} platzhalter="z. B. 991-12345-67" />
      </div></div>
      <div class="leiste">
        <button class="knopf gross">Speichern</button>
        <a class="knopf zweit" href={zurueck ? `#${zurueck}` : vorhanden ? `#/kunden/${vorhanden.id}` : '#/kunden'}>Abbrechen</a>
      </div>
    </form>
  );
}
