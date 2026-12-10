import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp } from '../app';
import { euro, euroZuCent } from '../kern/betraege';
import { monatsName, stichwortVorschlag, type Buchung, type Kategorie } from '../kern/haushalt';
import { heute, neueId } from '../speicher/daten';
import { Icon } from '../icons';
import { datum } from '../ui';

const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

function monatVerschieben(ym: string, d: number): string {
  const [j, m] = ym.split('-').map(Number);
  const x = new Date(j, m - 1 + d, 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
}

function MonatsWahl({ monat, setze }: { monat: string; setze: (m: string) => void }) {
  return (
    <div class="segment" style="align-items:center">
      <a onClick={() => setze(monatVerschieben(monat, -1))} title="Vormonat">‹</a>
      <span style="padding:5px 12px;font-weight:600;font-size:13.5px;min-width:130px;text-align:center">{monatsName(monat)}</span>
      <a onClick={() => setze(monatVerschieben(monat, 1))} title="Nächster Monat">›</a>
    </div>
  );
}

function useMonat(): [string, (m: string) => void] {
  const start = new URLSearchParams(location.hash.split('?')[1] ?? '').get('monat') ?? heute().slice(0, 7);
  return useState(start);
}

function summen(buchungen: Buchung[], kategorien: Kategorie[], monat: string) {
  const im = buchungen.filter((b) => b.datum.startsWith(monat));
  const einnahmen = im.filter((b) => b.betragCent > 0).reduce((s, b) => s + b.betragCent, 0);
  const ausgaben = im.filter((b) => b.betragCent < 0).reduce((s, b) => s - b.betragCent, 0);
  const proKat = new Map<string, number>();
  for (const b of im) if (b.betragCent < 0) proKat.set(b.kategorie ?? '', (proKat.get(b.kategorie ?? '') ?? 0) - b.betragCent);
  const liste = kategorien.filter((k) => !k.einnahme).map((k) => ({ k, betrag: proKat.get(k.id) ?? 0 }))
    .concat(proKat.has('') ? [{ k: { id: '', name: 'Ohne Kategorie', symbol: '❔', farbe: '#eee6dd', regeln: [] } as Kategorie, betrag: proKat.get('')! }] : []);
  return { im, einnahmen, ausgaben, liste: liste.sort((a, b) => b.betrag - a.betrag) };
}

// ------------------------------------------------------------ Übersicht ----
export function HaushaltUebersicht() {
  const { daten, gehe } = useApp();
  const h = daten.haushalt;
  const [monat, setMonat] = useMonat();
  const s = summen(h.buchungen, h.kategorien, monat);
  const offen = h.einkauf.filter((e) => !e.erledigt);
  const ohne = s.im.filter((b) => !b.kategorie).length;
  const mitBudget = s.liste.filter((x) => x.k.budgetCent);
  const jahr = monat.slice(0, 4);
  const proMonat = MONATE.map((_, i) => {
    const ym = `${jahr}-${String(i + 1).padStart(2, '0')}`;
    return h.buchungen.filter((b) => b.datum.startsWith(ym) && b.betragCent < 0).reduce((x, b) => x - b.betragCent, 0);
  });
  const max = Math.max(...proMonat, 1);
  const stunde = new Date().getHours();

  return (
    <>
      <div class="kopfzeile">
        <div><h1>{stunde < 11 ? 'Guten Morgen' : stunde < 18 ? 'Hallo' : 'Guten Abend'}{daten.person ? `, ${daten.person}` : ''} 🌿</h1>
          <p class="unter">Euer Haushaltsbuch</p></div>
        <div class="rechts"><MonatsWahl monat={monat} setze={setMonat} />
          <a class="knopf" href="#/haushalt/ausgaben?neu=1"><Icon n="plus" groesse={18} /> Ausgabe eintragen</a></div>
      </div>
      {h.buchungen.length === 0 && (
        <div class="karte" style="background:var(--blau-zart)">
          <h2 style="margin-top:0">Los geht's 👋</h2>
          <p style="margin:0">Importiere die Umsätze eures gemeinsamen Kontos unter <a href="#/haushalt/ausgaben">Ausgaben</a> – oder trage die erste Ausgabe von Hand ein.
            Budgets legt ihr unter <a href="#/haushalt/budget">Budget</a> fest.</p>
        </div>
      )}
      <div class="kacheln">
        <div class="kachel"><div class="lbl">Einnahmen</div><div class="wert" style="color:var(--gruen)">{euro(s.einnahmen)}</div><div class="neben">{monatsName(monat)}</div></div>
        <div class="kachel"><div class="lbl">Ausgaben</div><div class="wert">{euro(s.ausgaben)}</div><div class="neben">{s.im.filter((b) => b.betragCent < 0).length} Buchungen</div></div>
        <div class={`kachel ${s.einnahmen - s.ausgaben < 0 ? 'warn' : ''}`}><div class="lbl">Übrig</div><div class="wert">{euro(s.einnahmen - s.ausgaben)}</div><div class="neben">Einnahmen − Ausgaben</div></div>
        <div class="kachel klickbar" onClick={() => gehe('/haushalt/einkauf')}><div class="lbl">Einkaufsliste</div><div class="wert">{offen.length}</div><div class="neben">{offen.slice(0, 3).map((e) => e.text).join(', ') || 'alles erledigt'}</div></div>
      </div>
      {ohne > 0 && <div class="meldung info">{ohne} Buchung{ohne === 1 ? '' : 'en'} ohne Kategorie. <a href={`#/haushalt/ausgaben?filter=ohne&monat=${monat}`}>Jetzt zuordnen →</a></div>}

      <div class="zwei">
        <div class="karte">
          <h2>Wofür ging das Geld?</h2>
          {s.liste.filter((x) => x.betrag).length === 0 ? <p class="grau">Noch keine Ausgaben in diesem Monat.</p> : (
            <div style="display:flex;flex-direction:column;gap:10px">
              {s.liste.filter((x) => x.betrag).map(({ k, betrag }) => (
                <a href={`#/haushalt/ausgaben?kategorie=${k.id || 'ohne'}&monat=${monat}`} style="color:inherit;text-decoration:none">
                  <div style="display:flex;justify-content:space-between;font-size:14px"><span>{k.symbol} {k.name}</span><b class="zahlen">{euro(betrag)}</b></div>
                  <div style="height:8px;border-radius:6px;background:#f1e7db;margin-top:4px;overflow:hidden">
                    <div style={{ width: `${(betrag / Math.max(s.ausgaben, 1)) * 100}%`, height: '100%', background: k.farbe, filter: 'saturate(1.6) brightness(.92)' }} />
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
        <div class="karte">
          <h2>Budget {monatsName(monat)}</h2>
          {mitBudget.length === 0 ? <p class="grau">Noch keine Budgets festgelegt. <a href="#/haushalt/budget">Budgets festlegen →</a></p> : (
            <div style="display:flex;flex-direction:column;gap:12px">
              {mitBudget.map(({ k, betrag }) => <BudgetBalken k={k} betrag={betrag} />)}
            </div>
          )}
        </div>
      </div>
      <div class="karte">
        <h2>Ausgaben {jahr}</h2>
        <div class="balken">
          {proMonat.map((w, i) => (
            <div class="spalte" title={`${MONATE[i]}: ${euro(w)}`} style="cursor:pointer" onClick={() => setMonat(`${jahr}-${String(i + 1).padStart(2, '0')}`)}>
              <div class={`saeule ${w > 0 ? '' : 'null'}`} style={{ height: `${Math.max(3, Math.round((w / max) * 130))}px`, outline: monat.endsWith(`-${String(i + 1).padStart(2, '0')}`) ? '2px solid var(--blau)' : 'none' }} />
              <span class="monat">{MONATE[i]}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function BudgetBalken({ k, betrag }: { k: Kategorie; betrag: number }) {
  const anteil = betrag / (k.budgetCent || 1);
  const farbe = anteil > 1 ? 'var(--rot)' : anteil > 0.85 ? 'var(--orange)' : 'var(--gruen)';
  return (
    <div>
      <div style="display:flex;justify-content:space-between;font-size:14px"><span>{k.symbol} {k.name}</span>
        <span class="zahlen"><b>{euro(betrag)}</b> <span class="grau">von {euro(k.budgetCent!)}</span></span></div>
      <div style="height:8px;border-radius:6px;background:#f1e7db;margin-top:4px;overflow:hidden">
        <div style={{ width: `${Math.min(100, anteil * 100)}%`, height: '100%', background: farbe, opacity: 0.75 }} />
      </div>
      <div class="klein" style={{ color: farbe, marginTop: '2px' }}>{anteil > 1 ? `${euro(betrag - k.budgetCent!)} drüber` : `noch ${euro(k.budgetCent! - betrag)} übrig`}</div>
    </div>
  );
}

// ------------------------------------------------------------- Ausgaben ----
export function HaushaltAusgaben() {
  const { daten, aktion, melde } = useApp();
  const h = daten.haushalt;
  const p = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const [monat, setMonat] = useMonat();
  const [filter, setFilter] = useState<string>(p.get('filter') ?? p.get('kategorie') ?? 'alle');
  const [suche, setSuche] = useState('');
  const [neu, setNeu] = useState(p.get('neu') === '1');
  const [ueber, setUeber] = useState(false);
  const kat = (id?: string) => h.kategorien.find((k) => k.id === id);

  const liste = h.buchungen.filter((b) => {
    if (!suche && !b.datum.startsWith(monat)) return false;
    if (suche && !`${b.name} ${b.zweck} ${b.notiz ?? ''}`.toLowerCase().includes(suche.toLowerCase())) return false;
    if (filter === 'ohne') return !b.kategorie;
    if (filter === 'ein') return b.betragCent > 0;
    if (filter === 'aus') return b.betragCent < 0;
    if (filter !== 'alle') return b.kategorie === filter;
    return true;
  });

  async function importieren(datei: File) {
    const r = await aktion('Lese Kontoauszug und ordne Kategorien zu …', async () =>
      daten.haushaltImportieren({ name: datei.name, bytes: new Uint8Array(await datei.arrayBuffer()) }));
    if (r) melde('ok', `${r.format}: ${r.neu} neue Buchungen${r.doppelt ? `, ${r.doppelt} schon vorhanden` : ''}.` + (r.ohneKategorie ? `\n${r.ohneKategorie} ohne Kategorie – bitte kurz zuordnen.` : '\nAlle automatisch kategorisiert. ✨'));
  }

  return (
    <>
      <div class="kopfzeile">
        <div><h1>Ausgaben & Einnahmen</h1><p class="unter">Gemeinsames Konto und Bargeld</p></div>
        <div class="rechts">
          <label class="knopf zweit"><Icon n="eingang" groesse={18} /> Kontoauszug importieren
            <input type="file" accept=".csv,.txt,.xml" style="display:none" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importieren(f); (e.target as HTMLInputElement).value = ''; }} /></label>
          <button class="knopf" onClick={() => setNeu(true)}><Icon n="plus" groesse={18} /> Ausgabe eintragen</button>
        </div>
      </div>

      {neu && <NeueBuchung schliessen={() => setNeu(false)} />}

      {h.buchungen.length === 0 && (
        <label class={`ablage ${ueber ? 'ueber' : ''}`} style="display:block;margin-bottom:18px"
          onDragOver={(e) => { e.preventDefault(); setUeber(true); }} onDragLeave={() => setUeber(false)}
          onDrop={(e) => { e.preventDefault(); setUeber(false); const f = e.dataTransfer?.files[0]; if (f) importieren(f); }}>
          <b>Umsätze des gemeinsamen Kontos hierher ziehen</b><br />
          <span class="klein">CSV-Export aus dem Online-Banking (die meisten deutschen Banken) oder CAMT (.xml). Mehrfach importieren ist kein Problem.</span>
          <input type="file" accept=".csv,.txt,.xml" style="display:none" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importieren(f); }} />
        </label>
      )}

      <div class="leiste">
        <MonatsWahl monat={monat} setze={setMonat} />
        <select value={filter} onChange={(e) => setFilter((e.target as HTMLSelectElement).value)} style="width:auto">
          <option value="alle">Alle Buchungen</option>
          <option value="aus">Nur Ausgaben</option>
          <option value="ein">Nur Einnahmen</option>
          <option value="ohne">❔ Ohne Kategorie</option>
          {h.kategorien.map((k) => <option value={k.id}>{k.symbol} {k.name}</option>)}
        </select>
        <div class="suchfeld" style="margin-left:auto"><Icon n="suche" groesse={16} /><input type="search" placeholder="In allen Monaten suchen …" value={suche} onInput={(e) => setSuche((e.target as HTMLInputElement).value)} /></div>
      </div>
      <table class="liste">
        <tr><th style="width:96px">Datum</th><th>Wer / Wofür</th><th style="width:230px">Kategorie</th><th class="r" style="width:120px">Betrag</th><th style="width:30px" /></tr>
        {liste.map((b) => <BuchungZeile b={b} kat={kat(b.kategorie)} />)}
        {!liste.length && <tr><td colSpan={5} class="leer">Keine Buchungen{suche ? ' gefunden' : ` im ${monatsName(monat)}`}.</td></tr>}
      </table>
    </>
  );
}

function BuchungZeile({ b, kat }: { b: Buchung; kat?: Kategorie }) {
  const { daten, aktion, melde } = useApp();
  const [frage, setFrage] = useState<string>();
  const regel = stichwortVorschlag(b);
  return (
    <>
      <tr>
        <td class="klein">{datum(b.datum)}</td>
        <td>
          <div class="fett" style="font-size:14px">{b.name || b.zweck.slice(0, 40) || '—'} {b.quelle === 'manuell' && <span class="badge b-entwurf" style="font-size:11px">von Hand{b.wer ? ` · ${b.wer}` : ''}</span>}</div>
          <div class="klein grau" style="max-width:460px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title={b.zweck}>{b.notiz || b.zweck}</div>
        </td>
        <td>
          <select value={b.kategorie ?? ''} style={`padding:6px 8px;font-size:13px;background:${kat?.farbe ?? '#fff'}`}
            onChange={(e) => {
              const k = (e.target as HTMLSelectElement).value;
              if (!k) return;
              if (b.quelle === 'konto' && regel) setFrage(k);
              else aktion('Speichere …', () => daten.kategorieSetzen(b.id, k));
            }}>
            <option value="">❔ Kategorie wählen</option>
            {daten.haushalt.kategorien.map((k) => <option value={k.id}>{k.symbol} {k.name}</option>)}
          </select>
        </td>
        <td class="r zahlen fett" style={b.betragCent > 0 ? 'color:var(--gruen)' : ''}>{b.betragCent > 0 ? '+' : ''}{euro(b.betragCent)}</td>
        <td>{b.quelle === 'manuell' && <button class="weg" title="Löschen" onClick={() => confirm('Eintrag löschen?') && aktion('Lösche …', () => daten.buchungLoeschen(b.id))}>×</button>}</td>
      </tr>
      {frage && (
        <tr><td colSpan={5} style="background:var(--blau-zart)">
          <span class="klein">Soll „<b>{regel}</b>“ künftig immer als <b>{daten.haushalt.kategorien.find((k) => k.id === frage)?.name}</b> eingeordnet werden?</span>{' '}
          <button class="knopf" style="padding:5px 12px;font-size:13px;margin-left:8px" onClick={async () => {
            const n = await aktion('Speichere Regel …', () => daten.kategorieSetzen(b.id, frage, regel));
            setFrage(undefined);
            if (n) melde('ok', `Regel gespeichert – ${n} weitere Buchung${n === 1 ? '' : 'en'} gleich mit zugeordnet.`);
          }}>Ja, immer</button>
          <button class="knopf zweit" style="padding:5px 12px;font-size:13px;margin-left:6px" onClick={async () => { await aktion('Speichere …', () => daten.kategorieSetzen(b.id, frage)); setFrage(undefined); }}>Nur dieses Mal</button>
        </td></tr>
      )}
    </>
  );
}

function NeueBuchung({ schliessen }: { schliessen: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [art, setArt] = useState<'aus' | 'ein'>('aus');
  const [betrag, setBetrag] = useState('');
  const [name, setName] = useState('');
  const [kategorie, setKategorie] = useState('');
  const [tag, setTag] = useState(heute());
  const [notiz, setNotiz] = useState('');
  return (
    <form class="karte" onSubmit={async (e) => {
      e.preventDefault();
      let cent: number;
      try { cent = Math.abs(euroZuCent(betrag)); } catch (x) { return melde('fehler', (x as Error).message); }
      if (!cent) return melde('fehler', 'Bitte einen Betrag eingeben.');
      const ok = await aktion('Speichere …', async () => {
        await daten.buchungSpeichern({ id: neueId(), datum: tag, betragCent: art === 'aus' ? -cent : cent, name: name.trim(), zweck: '', kategorie: kategorie || undefined, notiz: notiz.trim() || undefined, quelle: 'manuell', wer: daten.person });
        return true;
      });
      if (ok) { melde('ok', 'Eingetragen.'); setBetrag(''); setName(''); setNotiz(''); schliessen(); }
    }}>
      <div class="leiste"><h2 style="margin:0">Neuer Eintrag</h2>
        <div class="segment" style="margin-left:12px">
          <a class={art === 'aus' ? 'aktiv' : ''} onClick={() => setArt('aus')}>Ausgabe</a>
          <a class={art === 'ein' ? 'aktiv' : ''} onClick={() => setArt('ein')}>Einnahme</a>
        </div>
        <div class="rechts"><button type="button" class="weg" onClick={schliessen}>×</button></div>
      </div>
      <div class="raster">
        <div class="feld s1"><label>Betrag (€)</label><input type="text" inputMode="decimal" value={betrag} onInput={(e) => setBetrag((e.target as HTMLInputElement).value)} placeholder="0,00" autoFocus required /></div>
        <div class="feld s2"><label>Wofür / Wo</label><input type="text" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder="z. B. Wochenmarkt, Handwerker" required /></div>
        <div class="feld s2"><label>Kategorie</label>
          <select value={kategorie} onChange={(e) => setKategorie((e.target as HTMLSelectElement).value)}>
            <option value="">❔ wählen</option>
            {daten.haushalt.kategorien.filter((k) => art === 'ein' ? k.einnahme : !k.einnahme).map((k) => <option value={k.id}>{k.symbol} {k.name}</option>)}
          </select></div>
        <div class="feld s1"><label>Datum</label><input type="date" value={tag} onInput={(e) => setTag((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s6"><label>Notiz (optional)</label><input type="text" value={notiz} onInput={(e) => setNotiz((e.target as HTMLInputElement).value)} placeholder="z. B. bar bezahlt, Beleg in der Mappe" /></div>
      </div>
      <div class="leiste" style="margin:14px 0 0"><button class="knopf">Speichern</button></div>
    </form>
  );
}

// --------------------------------------------------------------- Budget ----
export function HaushaltBudget() {
  const { daten, aktion, melde } = useApp();
  const [kats, setKats] = useState<Kategorie[]>(() => structuredClone(daten.haushalt.kategorien));
  const [neuName, setNeuName] = useState('');
  const monat = heute().slice(0, 7);
  const s = summen(daten.haushalt.buchungen, daten.haushalt.kategorien, monat);
  const ausgegeben = (id: string) => s.liste.find((x) => x.k.id === id)?.betrag ?? 0;
  const gesamt = kats.filter((k) => !k.einnahme).reduce((x, k) => x + (k.budgetCent ?? 0), 0);
  const setze = (i: number, x: Partial<Kategorie>) => setKats(kats.map((k, j) => (j === i ? { ...k, ...x } : k)));
  return (
    <>
      <div class="kopfzeile">
        <div><h1>Budget</h1><p class="unter">Monatliche Grenzen je Kategorie · zusammen {euro(gesamt)} im Monat</p></div>
        <div class="rechts"><button class="knopf" onClick={async () => {
          if (await aktion('Speichere Budgets …', async () => { await daten.kategorienSpeichern(kats); return true; })) melde('ok', 'Budgets gespeichert.');
        }}>Speichern</button></div>
      </div>
      <table class="liste">
        <tr><th>Kategorie</th><th style="width:170px">Budget / Monat</th><th>Diesen Monat</th><th>Erkennt automatisch</th></tr>
        {kats.map((k, i) => (
          <tr>
            <td><span style={`display:inline-flex;width:30px;height:30px;border-radius:9px;align-items:center;justify-content:center;background:${k.farbe};margin-right:8px`}>{k.symbol}</span><b>{k.name}</b></td>
            <td>{k.einnahme ? <span class="grau klein">–</span> : (
              <input type="text" inputMode="decimal" placeholder="kein Budget" value={k.budgetCent ? euro(k.budgetCent, false) : ''}
                onChange={(e) => { const v = (e.target as HTMLInputElement).value; try { setze(i, { budgetCent: v.trim() ? euroZuCent(v) : undefined }); } catch { melde('fehler', `Ungültiger Betrag: ${v}`); } }} style="padding:6px 10px" />
            )}</td>
            <td>{!k.einnahme && k.budgetCent ? <BudgetBalken k={k} betrag={ausgegeben(k.id)} /> : <span class="zahlen">{k.einnahme ? '' : euro(ausgegeben(k.id))}</span>}</td>
            <td><input type="text" value={k.regeln.join(', ')} placeholder="Stichwörter, mit Komma getrennt" style="padding:6px 10px;font-size:13px"
              onChange={(e) => setze(i, { regeln: (e.target as HTMLInputElement).value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) })} /></td>
          </tr>
        ))}
      </table>
      <div class="leiste" style="margin-top:14px">
        <input type="text" placeholder="Neue Kategorie, z. B. Haustiere" value={neuName} onInput={(e) => setNeuName((e.target as HTMLInputElement).value)} style="max-width:280px" />
        <button class="knopf zweit" disabled={!neuName.trim()} onClick={() => { setKats([...kats.filter((k) => !k.einnahme), { id: neueId(), name: neuName.trim(), symbol: '✨', farbe: '#efe3d6', regeln: [] }, ...kats.filter((k) => k.einnahme)]); setNeuName(''); }}>+ Kategorie</button>
        <span class="hilfe">Danach „Speichern“ nicht vergessen.</span>
      </div>
    </>
  );
}

// -------------------------------------------------------- Einkaufsliste ----
export function Einkaufsliste() {
  const { daten, aktion, neu: aktualisieren } = useApp();
  const liste = daten.haushalt.einkauf;
  const [text, setText] = useState('');
  const [einfuegen, setEinfuegen] = useState(false);
  const [block, setBlock] = useState('');
  // Sofort-Anzeige beim Abhaken, bevor GitHub gespeichert hat
  const [lokal, setLokal] = useState<Record<string, boolean>>({});
  const ist = (e: { id: string; erledigt: boolean }) => lokal[e.id] ?? e.erledigt;
  const offen = useMemo(() => liste.filter((e) => !ist(e)), [liste, lokal]);
  const erledigt = useMemo(() => liste.filter((e) => ist(e)), [liste, lokal]);

  // Alle 20 Sekunden still nachladen, damit Änderungen vom anderen Handy auftauchen
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden) return;
      try { await daten.laden(); aktualisieren(); } catch { /* still */ }
    }, 20000);
    return () => clearInterval(t);
  }, []);

  const hinzufuegen = async (texte: string[]) => {
    const neue = texte.map((t) => t.replace(/^[-*•☐☑✓✔\s]+/, '').trim()).filter(Boolean);
    if (!neue.length) return;
    await aktion('Füge hinzu …', () => daten.einkaufAendern(`${neue.length} Artikel hinzugefügt`, (l) => [
      ...neue.map((t) => ({ id: neueId(), text: t, erledigt: false, von: daten.person, zeit: new Date().toISOString() })), ...l]));
  };
  const umschalten = async (id: string) => {
    const e = liste.find((x) => x.id === id);
    if (!e) return;
    const ziel = !ist(e);
    setLokal((x) => ({ ...x, [id]: ziel }));
    await aktion('', () => daten.einkaufAendern(ziel ? 'abgehakt' : 'wieder offen', (l) => l.map((x) => (x.id === id ? { ...x, erledigt: ziel } : x))));
    setLokal((x) => { const y = { ...x }; delete y[id]; return y; });
  };

  return (
    <div style="max-width:640px">
      <div class="kopfzeile">
        <div><h1>Einkaufsliste 🧺</h1><p class="unter">Gemeinsam – Änderungen erscheinen nach ein paar Sekunden auch beim anderen.</p></div>
      </div>
      <form class="karte" style="display:flex;gap:10px;padding:14px" onSubmit={async (e) => { e.preventDefault(); const t = text; setText(''); await hinzufuegen([t]); }}>
        <input type="text" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder="Was fehlt? z. B. Hafermilch" style="flex:1" />
        <button class="knopf" disabled={!text.trim()}><Icon n="plus" groesse={18} /></button>
      </form>
      <div class="karte" style="padding:6px 0">
        {offen.length === 0 && <div class="leer" style="padding:28px">Alles da. 🌿</div>}
        {offen.map((e) => (
          <label class="check" style="padding:12px 20px;border-bottom:1px solid var(--linie2);align-items:center;font-size:16px">
            <input type="checkbox" checked={false} onChange={() => umschalten(e.id)} style="width:20px;height:20px;margin:0" />
            <span style="flex:1">{e.text}</span>{e.von && <span class="klein grau">{e.von}</span>}
          </label>
        ))}
      </div>
      {erledigt.length > 0 && (
        <>
          <div class="leiste"><h2 style="margin:6px 0">Erledigt</h2>
            <div class="rechts"><button class="knopf zweit" style="padding:6px 12px;font-size:13px" onClick={() => aktion('Räume auf …', () => daten.einkaufAendern('erledigte entfernt', (l) => l.filter((e) => !e.erledigt)))}>Erledigte entfernen</button></div></div>
          <div class="karte" style="padding:6px 0;opacity:.65">
            {erledigt.map((e) => (
              <label class="check" style="padding:10px 20px;border-bottom:1px solid var(--linie2);align-items:center">
                <input type="checkbox" checked onChange={() => umschalten(e.id)} style="width:18px;height:18px;margin:0" />
                <span style="text-decoration:line-through">{e.text}</span>
              </label>
            ))}
          </div>
        </>
      )}
      <p class="hilfe" style="margin-top:20px">
        <a onClick={() => setEinfuegen(!einfuegen)}>Liste aus Google Notizen übernehmen</a> – in Google Notizen die Liste öffnen, alles markieren und kopieren, hier einfügen.
      </p>
      {einfuegen && (
        <div class="karte">
          <textarea value={block} onInput={(e) => setBlock((e.target as HTMLTextAreaElement).value)} placeholder={'Milch\nBrot\nÄpfel'} style="min-height:150px" />
          <div class="leiste" style="margin:12px 0 0"><button class="knopf" onClick={async () => { await hinzufuegen(block.split(/\r?\n/)); setBlock(''); setEinfuegen(false); }}>Alle übernehmen</button></div>
        </div>
      )}
    </div>
  );
}
