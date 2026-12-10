import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { abgleich, type Umsatz } from '../kern/bank';
import { euro } from '../kern/betraege';
import { Icon } from '../icons';
import { datum } from '../ui';

type Filter = 'alle' | 'ein' | 'aus' | 'offen';

export function Bank() {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const [filter, setFilter] = useState<Filter>('alle');
  const [suche, setSuche] = useState('');
  const [ueber, setUeber] = useState(false);
  const [hilfe, setHilfe] = useState(fd.bank.length === 0);

  const offenePosten = fd.index.rechnungen.filter((r) => r.art === 'rechnung' && r.status === 'ausgestellt' && !r.bezahltAm);
  const op = offenePosten.map((r) => ({ nummer: r.nummer, bruttoCent: r.bruttoCent, kundeName: r.kundeName }));
  const q = suche.toLowerCase();
  const liste = fd.bank.filter((u) => {
    if (q && !`${u.name} ${u.zweck} ${u.rechnung ?? ''}`.toLowerCase().includes(q)) return false;
    if (filter === 'ein') return u.betragCent > 0;
    if (filter === 'aus') return u.betragCent < 0;
    if (filter === 'offen') return u.betragCent > 0 && !u.rechnung && !u.ignoriert;
    return true;
  });
  const monat = new Date().toISOString().slice(0, 7);
  const imMonat = fd.bank.filter((u) => u.datum.startsWith(monat));
  const ein = imMonat.filter((u) => u.betragCent > 0).reduce((s, u) => s + u.betragCent, 0);
  const aus = imMonat.filter((u) => u.betragCent < 0).reduce((s, u) => s + u.betragCent, 0);
  const unzugeordnet = fd.bank.filter((u) => u.betragCent > 0 && !u.rechnung && !u.ignoriert).length;

  async function importieren(datei: File) {
    const r = await aktion('Lese Kontoauszug und gleiche Zahlungen ab …', async () =>
      daten.kontoauszugImportieren({ name: datei.name, bytes: new Uint8Array(await datei.arrayBuffer()) }));
    if (r) {
      setHilfe(false);
      melde('ok', `${r.format}: ${r.neu} neue Umsätze${r.doppelt ? `, ${r.doppelt} bereits vorhanden` : ''}.` +
        (r.zugeordnet.length ? `\nAutomatisch als bezahlt markiert: ${r.zugeordnet.join(', ')}` : ''));
    }
  }

  return (
    <>
      <div class="kopfzeile">
        <div><h1>Bank</h1><p class="unter">Kontoumsätze importieren und Zahlungseingänge den Rechnungen zuordnen</p></div>
        <div class="rechts"><label class="knopf"><Icon n="eingang" groesse={18} /> Kontoauszug importieren
          <input type="file" accept=".csv,.txt,.xml" style="display:none" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importieren(f); (e.target as HTMLInputElement).value = ''; }} />
        </label></div>
      </div>

      <div class="kacheln">
        <div class="kachel"><div class="lbl">Eingänge diesen Monat</div><div class="wert" style="color:var(--gruen)">{euro(ein)}</div></div>
        <div class="kachel"><div class="lbl">Ausgänge diesen Monat</div><div class="wert">{euro(aus)}</div></div>
        <div class={`kachel klickbar ${unzugeordnet ? '' : ''}`} onClick={() => setFilter('offen')}><div class="lbl">Eingänge ohne Rechnung</div><div class="wert">{unzugeordnet}</div><div class="neben">zum Prüfen</div></div>
        <div class="kachel"><div class="lbl">Offene Rechnungen</div><div class="wert">{offenePosten.length}</div><div class="neben">{euro(offenePosten.reduce((s, r) => s + r.bruttoCent, 0))}</div></div>
      </div>

      <label class={`ablage ${ueber ? 'ueber' : ''}`} style="display:block;padding:26px;margin-bottom:18px"
        onDragOver={(e) => { e.preventDefault(); setUeber(true); }} onDragLeave={() => setUeber(false)}
        onDrop={(e) => { e.preventDefault(); setUeber(false); const f = e.dataTransfer?.files[0]; if (f) importieren(f); }}>
        <b>Umsatz-Datei hierher ziehen</b> · CSV von Commerzbank oder Deutsche Bank, oder CAMT (.xml)<br />
        <span class="klein">Mehrfach importieren ist kein Problem – bereits vorhandene Umsätze werden erkannt. <a onClick={(e) => { e.preventDefault(); setHilfe(!hilfe); }}>So exportierst du die Datei</a></span>
        <input type="file" accept=".csv,.txt,.xml" style="display:none" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importieren(f); (e.target as HTMLInputElement).value = ''; }} />
      </label>

      {hilfe && (
        <div class="zwei" style="margin-bottom:18px">
          <div class="karte anleitung"><h2>Commerzbank</h2><ol>
            <li>Im Online-Banking (Browser) anmelden → <b>Umsätze</b> des Kontos öffnen</li>
            <li>Zeitraum wählen (z. B. letzter Monat)</li>
            <li>Rechts über der Liste auf <b>Export</b> bzw. das Download-Symbol → <b>CSV</b></li>
            <li>Die Datei hier hineinziehen</li></ol></div>
          <div class="karte anleitung"><h2>Deutsche Bank</h2><ol>
            <li>Im Online-Banking anmelden → Konto → <b>Umsätze</b></li>
            <li>Zeitraum einstellen</li>
            <li>Unten bzw. über der Liste <b>„CSV-Export“</b> (oder „Umsätze exportieren“ → CSV)</li>
            <li>Die Datei hier hineinziehen</li></ol></div>
        </div>
      )}

      {fd.bank.length > 0 && (
        <>
          <div class="leiste">
            <div class="segment">
              {([['alle', 'Alle'], ['ein', 'Eingänge'], ['aus', 'Ausgänge'], ['offen', `Zuzuordnen${unzugeordnet ? ` (${unzugeordnet})` : ''}`]] as [Filter, string][]).map(([f, t]) => (
                <a class={filter === f ? 'aktiv' : ''} onClick={() => setFilter(f)}>{t}</a>
              ))}
            </div>
            <div class="suchfeld" style="margin-left:auto"><Icon n="suche" groesse={16} /><input type="search" placeholder="Name, Zweck …" value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} /></div>
          </div>
          <table class="liste">
            <tr><th style="width:100px">Datum</th><th>Name / Verwendungszweck</th><th class="r" style="width:130px">Betrag</th><th style="width:280px">Rechnung</th></tr>
            {liste.slice(0, 500).map((u) => <Zeile u={u} op={op} />)}
            {!liste.length && <tr><td colSpan={4} class="leer">Keine Umsätze für diesen Filter.</td></tr>}
          </table>
        </>
      )}
    </>
  );
}

function Zeile({ u, op }: { u: Umsatz; op: { nummer: string; bruttoCent: number; kundeName: string }[] }) {
  const { daten, aktion } = useApp();
  const [wahl, setWahl] = useState('');
  const vorschlag = abgleich(u, op);
  const zuordnen = (nummer: string) => aktion('Ordne zu …', () => daten.umsatzZuordnen(u.id, { nummer }));
  return (
    <tr style={u.ignoriert ? 'opacity:.5' : ''}>
      <td class="klein">{datum(u.datum)}</td>
      <td><div class="fett" style="font-size:14px">{u.name || u.art || '—'}</div><div class="klein grau" style="max-width:520px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title={u.zweck}>{u.zweck}</div></td>
      <td class="r zahlen fett" style={u.betragCent > 0 ? 'color:var(--gruen)' : ''}>{u.betragCent > 0 ? '+' : ''}{euro(u.betragCent)}</td>
      <td class="klein">
        {u.rechnung ? (
          <span><a href={`#/rechnungen/${u.rechnung}`} class="badge b-bezahlt">{u.rechnung}</a> <span class="grau">{u.zuordnung === 'automatisch' ? 'automatisch' : ''}</span>{' '}
            <a class="grau" onClick={() => aktion('Löse Zuordnung …', () => daten.umsatzZuordnen(u.id, { loesen: true }))}>lösen</a></span>
        ) : u.betragCent > 0 && !u.ignoriert ? (
          vorschlag ? (
            <span><button class="knopf" style="padding:5px 10px;font-size:13px" onClick={() => zuordnen(vorschlag.nummer)}>{vorschlag.nummer} zuordnen</button>
              <div class="grau" style="margin-top:3px">{vorschlag.grund}</div></span>
          ) : op.length ? (
            <span style="display:flex;gap:6px">
              <select value={wahl} onChange={(e) => setWahl((e.target as HTMLSelectElement).value)} style="padding:5px 8px;font-size:13px">
                <option value="">Rechnung wählen …</option>
                {op.map((o) => <option value={o.nummer}>{o.nummer} · {euro(o.bruttoCent)} · {o.kundeName.slice(0, 18)}</option>)}
              </select>
              <button class="knopf zweit" style="padding:5px 10px;font-size:13px" disabled={!wahl} onClick={() => zuordnen(wahl)}>OK</button>
              <a class="grau" title="Kein Rechnungseingang (z. B. Privateinlage)" onClick={() => aktion('…', () => daten.umsatzZuordnen(u.id, { ignorieren: true }))}>ignorieren</a>
            </span>
          ) : <span class="grau">keine offene Rechnung</span>
        ) : u.ignoriert ? <a class="grau" onClick={() => aktion('…', () => daten.umsatzZuordnen(u.id, { ignorieren: false }))}>ignoriert – wieder anzeigen</a>
          : u.betragCent < 0 ? <a href={`#/ausgaben?neu=1&text=${encodeURIComponent(u.name || u.zweck.slice(0, 60))}&betrag=${encodeURIComponent(euro(-u.betragCent, false))}&datum=${u.datum}&quelle=${encodeURIComponent(`Geschäftskonto ${u.datum.split('-').reverse().join('.')}`)}`}>als Betriebsausgabe erfassen</a> : null}
      </td>
    </tr>
  );
}
