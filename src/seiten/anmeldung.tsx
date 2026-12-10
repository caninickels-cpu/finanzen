import { useState } from 'preact/hooks';
import type { Verbindung } from '../speicher/github';

export function Anmeldung({ fehler, onVerbinden, onDemo }: { fehler?: string; onVerbinden: (v: Verbindung) => void; onDemo: () => void }) {
  const [v, setV] = useState<Verbindung>({ token: '', owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' });
  const setze = (k: keyof Verbindung) => (e: Event) => setV({ ...v, [k]: (e.target as HTMLInputElement).value.trim() });
  return (
    <div class="einzeln">
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:24px">
        <div class="logo" style="width:48px;height:48px;font-size:22px;border-radius:12px">R</div>
        <div><h1>Rechnungen</h1><p class="unter">Rechnungen &amp; E-Rechnungen für deine Firmen</p></div>
      </div>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="karte">
        <p style="margin-top:0">
          Die App speichert alle Daten in deinem <b>privaten</b> GitHub-Repository. Dafür braucht sie einmalig pro Gerät
          einen Zugangsschlüssel (Token), der <b>nur</b> auf dieses eine Repository zugreifen darf.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onVerbinden(v);
          }}
        >
          <div class="raster">
            <div class="feld s6">
              <label>Token *</label>
              <input type="password" value={v.token} onInput={setze('token')} placeholder="github_pat_…" autoComplete="off" required />
            </div>
            <div class="feld s3"><label>GitHub-Konto</label><input type="text" value={v.owner} onInput={setze('owner')} /></div>
            <div class="feld s3"><label>Daten-Repository</label><input type="text" value={v.repo} onInput={setze('repo')} /></div>
          </div>
          <div class="leiste" style="margin-top:16px">
            <button class="knopf gross">Verbinden</button>
            <button type="button" class="knopf zweit" onClick={onDemo}>Erst mal ausprobieren (Demo ohne GitHub)</button>
          </div>
        </form>
      </div>
      <div class="karte anleitung">
        <h2>So bekommst du den Token (2 Minuten)</h2>
        <ol>
          <li>Öffne <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a></li>
          <li><b>Token name:</b> z. B. <code>Rechnungen Laptop</code> · <b>Expiration:</b> 1 Jahr (oder „No expiration“)</li>
          <li><b>Repository access:</b> „Only select repositories“ → <code>rechnungen-daten</code></li>
          <li><b>Permissions → Repository permissions:</b><br />
            <code>Contents</code>: <b>Read and write</b> · <code>Commit statuses</code>: <b>Read-only</b></li>
          <li>„Generate token“ klicken, Token kopieren und oben einfügen.</li>
        </ol>
        <p class="hilfe">
          Der Token bleibt nur in diesem Browser gespeichert. Für deine Frau: Sie kann mit deinem Konto einen eigenen Token
          für ihr Gerät erzeugen – oder du lädst sie unter „Settings → Collaborators“ in <code>rechnungen-daten</code> ein und
          sie erstellt den Token mit ihrem eigenen GitHub-Konto (dann steht im Protokoll, wer was gemacht hat).
        </p>
      </div>
    </div>
  );
}
