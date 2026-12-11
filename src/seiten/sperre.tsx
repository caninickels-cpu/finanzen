import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { entsperren, pinPruefen, sperreErzeugen, sperren } from '../kern/sperre';
import { anmelden } from '../speicher/zugang';
import { Icon } from '../icons';

/** Bildschirm, wenn ein Personen-Bereich mit PIN gesperrt ist */
export function SperrBildschirm({ weiter }: { weiter: () => void }) {
  const { daten, gehe, aktion, melde } = useApp();
  const f = daten.aktiv!.firma;
  const [pin, setPin] = useState('');
  const [falsch, setFalsch] = useState(false);
  const [vergessen, setVergessen] = useState(false);
  const [pw, setPw] = useState('');
  const pruefen = async (p: string) => {
    if (await pinPruefen(p, f.sperre!)) { entsperren(f.id); weiter(); }
    else { setFalsch(true); setPin(''); }
  };
  return (
    <div class="sperre">
      <span class="schloss"><Icon n="schloss" groesse={30} /></span>
      <h1>{f.name}</h1>
      <p class="grau">Dieser Bereich ist mit einer PIN geschützt.</p>
      {!vergessen ? (
        <form onSubmit={(e) => { e.preventDefault(); pruefen(pin); }}>
          <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} placeholder="PIN"
            class={falsch ? 'falsch' : ''} onInput={(e) => { setFalsch(false); setPin((e.target as HTMLInputElement).value); }} />
          {falsch && <p class="fehlertext">Falsche PIN – bitte nochmal.</p>}
          <button class="knopf gross" style="width:100%;justify-content:center">Öffnen</button>
          <p style="margin:18px 0 0"><a class="hilfe" onClick={() => setVergessen(true)}>PIN vergessen?</a> · <a class="hilfe" onClick={() => gehe('/')}>Zur Startseite</a></p>
        </form>
      ) : (
        <form onSubmit={async (e) => {
          e.preventDefault();
          const name = f.sperre!.von ?? daten.benutzer;
          const ok = await aktion('Prüfe Passwort …', async () => { await anmelden(name, pw); return true; });
          if (!ok) return;
          await aktion('Entferne PIN …', async () => { await daten.firmaSpeichern({ ...daten.aktiv!.firma, sperre: undefined }); return true; });
          entsperren(f.id); melde('ok', 'PIN entfernt. Ihr könnt in den Einstellungen eine neue festlegen.'); weiter();
        }}>
          <p class="grau" style="margin-top:0">Mit dem Anmelde-Passwort von <b>{f.sperre!.von ?? daten.benutzer}</b> lässt sich die PIN selbst entfernen. Passwort auch vergessen? Abmelden und auf der Anmeldeseite „Passwort vergessen?“ wählen.</p>
          <input type="password" value={pw} placeholder="Anmelde-Passwort" onInput={(e) => setPw((e.target as HTMLInputElement).value)} />
          <button class="knopf gross" style="width:100%;justify-content:center">PIN entfernen</button>
          <p style="margin:18px 0 0"><a class="hilfe" onClick={() => setVergessen(false)}>Zurück</a></p>
        </form>
      )}
    </div>
  );
}

const keinEnter = (e: KeyboardEvent) => { if (e.key === 'Enter') e.preventDefault(); };

/** Einstellung: PIN festlegen, ändern, entfernen */
export function PinEinstellung() {
  const { daten, aktion, melde } = useApp();
  const f = daten.aktiv!.firma;
  const [modus, setModus] = useState<'' | 'neu' | 'weg'>('');
  const [a, setA] = useState(''); const [b, setB] = useState(''); const [alt, setAlt] = useState('');
  const fertig = () => { setModus(''); setA(''); setB(''); setAlt(''); };
  return (
    <div class="karte pin-karte">
      <div class="leiste" style="margin:0 0 6px;align-items:center"><span class="pin-symbol"><Icon n="schloss" groesse={18} /></span><h2 style="margin:0">PIN-Sperre für {f.name.split(' ')[0]}</h2>
        <span class={`badge ${f.sperre ? 'b-bezahlt' : ''}`} style="margin-left:auto">{f.sperre ? 'an' : 'aus'}</span></div>
      <p class="grau" style="margin:0 0 12px">{f.sperre
        ? 'Dieser Bereich (Firma und Privat) ist mit einer PIN geschützt. Zuhause bleibt für beide offen.'
        : 'Optional: Diesen Bereich (Firma und Privat) mit einer PIN schützen. Zuhause bleibt für beide offen.'}
        {' '}Das ist ein Sichtschutz in der App, die Daten selbst sind nicht verschlüsselt.</p>
      {!modus && <div class="leiste" style="margin:0">
        <button type="button" class="knopf zweit" onClick={() => setModus('neu')}><Icon n="schloss" groesse={16} /> {f.sperre ? 'PIN ändern' : 'PIN festlegen'}</button>
        {f.sperre && <button type="button" class="knopf text" onClick={() => setModus('weg')}>PIN entfernen</button>}
        {f.sperre && <button type="button" class="knopf text" onClick={() => { sperren(f.id); location.hash = '#/'; }}>Jetzt sperren</button>}
      </div>}
      {modus === 'neu' && <div class="raster">
        {f.sperre && <div class="feld s2"><label>Bisherige PIN</label><input type="password" inputMode="numeric" onKeyDown={keinEnter} value={alt} onInput={(e) => setAlt((e.target as HTMLInputElement).value)} /></div>}
        <div class="feld s2"><label>Neue PIN (mind. 4 Zeichen)</label><input type="password" inputMode="numeric" onKeyDown={keinEnter} value={a} onInput={(e) => setA((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s2"><label>Neue PIN wiederholen</label><input type="password" inputMode="numeric" onKeyDown={keinEnter} value={b} onInput={(e) => setB((e.target as HTMLInputElement).value)} /></div>
        <div class="s6 leiste" style="margin:0">
          <button type="button" class="knopf" onClick={async () => {
            if (a.length < 4) return melde('fehler', 'Die PIN muss mindestens 4 Zeichen haben.');
            if (a !== b) return melde('fehler', 'Die beiden PINs stimmen nicht überein.');
            if (f.sperre && !(await pinPruefen(alt, f.sperre))) return melde('fehler', 'Die bisherige PIN ist falsch.');
            const s = await sperreErzeugen(a, daten.benutzer);
            if (await aktion('Speichere PIN …', async () => { await daten.firmaSpeichern({ ...daten.aktiv!.firma, sperre: s }); return true; })) { entsperren(f.id); melde('ok', 'PIN gespeichert.'); fertig(); }
          }}>PIN speichern</button>
          <button type="button" class="knopf text" onClick={fertig}>Abbrechen</button>
        </div>
      </div>}
      {modus === 'weg' && <div class="raster">
        <div class="feld s2"><label>Aktuelle PIN</label><input type="password" inputMode="numeric" onKeyDown={keinEnter} value={alt} onInput={(e) => setAlt((e.target as HTMLInputElement).value)} /></div>
        <div class="s6 leiste" style="margin:0">
          <button type="button" class="knopf gefahr" onClick={async () => {
            if (!f.sperre || !(await pinPruefen(alt, f.sperre))) return melde('fehler', 'Die PIN ist falsch.');
            if (await aktion('Entferne PIN …', async () => { await daten.firmaSpeichern({ ...daten.aktiv!.firma, sperre: undefined }); return true; })) { melde('ok', 'PIN entfernt.'); fertig(); }
          }}>PIN entfernen</button>
          <button type="button" class="knopf text" onClick={fertig}>Abbrechen</button>
        </div>
      </div>}
    </div>
  );
}
