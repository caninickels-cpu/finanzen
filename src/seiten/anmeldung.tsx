import { useState } from 'preact/hooks';
import type { Verbindung } from '../speicher/github';
import { einrichten, entsperren, geraetEingerichtet, geraetZuruecksetzen } from '../speicher/schloss';

interface Props {
  fehler?: string;
  altToken?: string; // Token aus der früheren Version (Umstellung auf Passwort)
  onVerbinden: (v: Verbindung, person: string) => Promise<boolean>;
  onDemo: () => void;
}

function Kopf() {
  return (
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:24px">
      <div class="logo" style="width:52px;height:52px;font-size:24px;border-radius:14px">N</div>
      <div><h1>Nickels</h1><p class="unter">Haushaltsbuch &amp; Rechnungen</p></div>
    </div>
  );
}

export function Anmeldung({ fehler, altToken, onVerbinden, onDemo }: Props) {
  const geraet = geraetEingerichtet();
  const [modus, setModus] = useState<'login' | 'einrichten'>(geraet ? 'login' : 'einrichten');
  const [passwort, setPasswort] = useState('');
  const [fehlerLokal, setFehlerLokal] = useState<string>();
  const [warte, setWarte] = useState(false);

  if (modus === 'login' && geraet) {
    return (
      <div class="einzeln" style="max-width:440px;padding-top:12vh">
        <Kopf />
        <form class="karte" onSubmit={async (e) => {
          e.preventDefault();
          setWarte(true); setFehlerLokal(undefined);
          try {
            const { v, person } = await entsperren(passwort);
            await onVerbinden(v, person);
          } catch (x) { setFehlerLokal((x as Error).message); }
          setWarte(false);
        }}>
          <h2 style="margin-top:0">Willkommen zurück{geraet.person ? `, ${geraet.person}` : ''} 🌿</h2>
          {(fehlerLokal || fehler) && <div class="meldung fehler">{fehlerLokal || fehler}</div>}
          <div class="feld"><label>Passwort</label>
            <input type="password" value={passwort} onInput={(e) => setPasswort((e.target as HTMLInputElement).value)} autoFocus autoComplete="current-password" required /></div>
          <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px" disabled={warte}>{warte ? 'Einen Moment …' : 'Anmelden'}</button>
          <p class="hilfe" style="margin:16px 0 0;text-align:center">
            Passwort vergessen? <a onClick={() => { if (confirm('Dieses Gerät neu einrichten? Du brauchst dafür einen GitHub-Token. Eure Daten bleiben erhalten.')) { geraetZuruecksetzen(); setModus('einrichten'); } }}>Gerät neu einrichten</a>
          </p>
        </form>
      </div>
    );
  }
  return <Einrichtung fehler={fehler} altToken={altToken} onVerbinden={onVerbinden} onDemo={onDemo} />;
}

function Einrichtung({ fehler, altToken, onVerbinden, onDemo }: Props) {
  const [v, setV] = useState<Verbindung>({ token: altToken ?? '', owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' });
  const [person, setPerson] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehlerLokal, setFehlerLokal] = useState<string>();
  const [warte, setWarte] = useState(false);
  const setze = (k: keyof Verbindung) => (e: Event) => setV({ ...v, [k]: (e.target as HTMLInputElement).value.trim() });

  return (
    <div class="einzeln">
      <Kopf />
      <form class="karte" onSubmit={async (e) => {
        e.preventDefault();
        setFehlerLokal(undefined);
        if (!person) return setFehlerLokal('Bitte auswählen, wer dieses Gerät benutzt.');
        if (pw1.length < 8) return setFehlerLokal('Das Passwort sollte mindestens 8 Zeichen haben.');
        if (pw1 !== pw2) return setFehlerLokal('Die beiden Passwörter stimmen nicht überein.');
        setWarte(true);
        // Erst speichern (verschlüsselt), dann verbinden – schlägt das Verbinden fehl, wird zurückgesetzt
        await einrichten(v, pw1, person);
        const ok = await onVerbinden(v, person);
        if (!ok) geraetZuruecksetzen();
        setWarte(false);
      }}>
        <h2 style="margin-top:0">{altToken ? 'Neu: Anmeldung mit Passwort' : 'Dieses Gerät einrichten'}</h2>
        <p style="margin-top:0">{altToken
          ? 'Ab jetzt meldest du dich mit einem eigenen Passwort an. Lege es einmal fest – der GitHub-Token bleibt verschlüsselt auf diesem Gerät.'
          : 'Einmalig pro Gerät: GitHub-Token eintragen und ein Passwort festlegen. Danach meldest du dich nur noch mit dem Passwort an.'}</p>
        {(fehlerLokal || fehler) && <div class="meldung fehler">{fehlerLokal || fehler}</div>}
        <div class="raster">
          <div class="feld s6"><label>Wer benutzt dieses Gerät?</label>
            <div class="segment" style="width:max-content">
              {['Carsten', 'Daniela'].map((n) => <a class={person === n ? 'aktiv' : ''} onClick={() => setPerson(n)}>{n}</a>)}
            </div></div>
          {!altToken && <div class="feld s6"><label>GitHub-Token *</label>
            <input type="password" value={v.token} onInput={setze('token')} placeholder="github_pat_…" autoComplete="off" required /></div>}
          <div class="feld s3"><label>Neues Passwort *</label><input type="password" value={pw1} onInput={(e) => setPw1((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
          <div class="feld s3"><label>Passwort wiederholen *</label><input type="password" value={pw2} onInput={(e) => setPw2((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
          {!altToken && <>
            <div class="feld s3"><label>GitHub-Konto</label><input type="text" value={v.owner} onInput={setze('owner')} /></div>
            <div class="feld s3"><label>Daten-Repository</label><input type="text" value={v.repo} onInput={setze('repo')} /></div>
          </>}
        </div>
        <div class="leiste" style="margin:18px 0 0">
          <button class="knopf gross" disabled={warte}>{warte ? 'Einen Moment …' : 'Einrichten & anmelden'}</button>
          {!altToken && <button type="button" class="knopf zweit" onClick={onDemo}>Erst mal ausprobieren (Demo)</button>}
        </div>
      </form>
      {!altToken && (
        <div class="karte anleitung">
          <h2>So bekommst du den Token (2 Minuten)</h2>
          <ol>
            <li>Öffne <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a></li>
            <li><b>Token name:</b> z. B. <code>Nickels iPhone Daniela</code> · <b>Expiration:</b> 1 Jahr</li>
            <li><b>Repository access:</b> „Only select repositories“ → <code>rechnungen-daten</code></li>
            <li><b>Permissions:</b> <code>Contents</code>: <b>Read and write</b> · <code>Commit statuses</code>: <b>Read-only</b></li>
            <li>„Generate token“ klicken, den grünen Token kopieren und oben einfügen.</li>
          </ol>
          <p class="hilfe">Der Token wird mit deinem Passwort verschlüsselt und nur auf diesem Gerät gespeichert.</p>
        </div>
      )}
    </div>
  );
}
