import { useEffect, useState } from 'preact/hooks';
import type { Verbindung } from '../speicher/github';
import { einrichten as geraetEinrichten, entsperren, geraetEingerichtet, geraetZuruecksetzen } from '../speicher/schloss';
import { GitHubSpeicher } from '../speicher/github';
import { anmelden, appRepo, benutzerSpeichern, MIN_LAENGE, mitCodeNeuesPasswort, zugangLaden } from '../speicher/zugang';
import { nachReset, resetAnfordern, resetEinloesen } from '../speicher/mailreset';

interface Props {
  fehler?: string;
  altToken?: string; // Token aus der früheren Version (Umstellung auf Passwort)
  onVerbinden: (v: Verbindung, person: string) => Promise<boolean>;
  onDemo: () => void;
}

function Kopf() {
  return (
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:24px">
      <img class="app-symbol" src="./icon-192-cd.png" alt="" style="width:56px;height:56px;border-radius:15px" />
      <div><h1>C&amp;D Finanzen</h1><p class="unter">Zuhause, Firmen &amp; Privat</p></div>
    </div>
  );
}

const NAME_KEY = 'finanzen.benutzer';

export function Anmeldung({ fehler, altToken, onVerbinden, onDemo }: Props) {
  const resetParam = new URLSearchParams(location.hash.startsWith('#/passwort-neu') ? location.hash.split('?')[1] ?? '' : '');
  const [modus, setModus] = useState<'login' | 'einrichten' | 'vergessen' | 'code' | 'neu'>(resetParam.get('g') ? 'neu' : altToken ? 'einrichten' : 'login');
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [passwort, setPasswort] = useState('');
  const [fehlerLokal, setFehlerLokal] = useState<string>();
  const [warte, setWarte] = useState(false);

  // Noch gar nichts eingerichtet (weder für alle Geräte noch auf diesem Gerät)? Dann direkt zur Einrichtung.
  useEffect(() => {
    if (modus !== 'login' || geraetEingerichtet()) return;
    zugangLaden().then(({ datei }) => { if (!datei) setModus('einrichten'); }).catch(() => undefined);
  }, []);

  if (modus === 'login') {
    return (
      <div class="einzeln" style="max-width:440px;padding-top:10vh">
        <Kopf />
        <form class="karte" onSubmit={async (e) => {
          e.preventDefault();
          setWarte(true); setFehlerLokal(undefined);
          try {
            let v: Verbindung;
            try {
              v = await anmelden(name, passwort);
            } catch (x) {
              // Anmeldung, die nur auf diesem Gerät gespeichert ist
              if (!geraetEingerichtet()) throw x;
              try { v = (await entsperren(passwort)).v; } catch { throw new Error('Benutzername oder Passwort ist falsch.'); }
            }
            localStorage.setItem(NAME_KEY, name.trim());
            await onVerbinden(v, name.trim());
          } catch (x) { setFehlerLokal((x as Error).message); }
          setWarte(false);
        }}>
          <h2 style="margin-top:0">Anmelden</h2>
          {(fehlerLokal || fehler) && <div class="meldung fehler">{fehlerLokal || fehler}
            {/Token|Schlüssel|Repository/.test(fehlerLokal || fehler || '') && <div style="margin-top:8px">
              {/nicht gefunden|keinen Zugriff/.test(fehlerLokal || fehler || '') && <>Bei GitHub muss beim Schlüssel unter „Repository access“ <b>rechnungen-daten</b> angehakt sein (und zusätzlich <b>{appRepo().repo}</b>). </>}
              <a onClick={() => setModus('einrichten')}><b>GitHub-Schlüssel neu eingeben →</b></a></div>}
          </div>}
          <div class="feld"><label>Benutzername</label>
            <input type="text" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} autoFocus={!name} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellcheck={false} required /></div>
          <div class="feld" style="margin-top:14px"><label>Passwort</label>
            <input type="password" value={passwort} onInput={(e) => setPasswort((e.target as HTMLInputElement).value)} autoFocus={!!name} autoComplete="current-password" required /></div>
          <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Anmelden'}</button>
          <p style="text-align:center;margin:14px 0 0"><a class="hilfe" onClick={() => setModus('vergessen')}>Passwort vergessen?</a></p>
        </form>
        <p class="hilfe" style="text-align:center;margin-top:18px">
          <a onClick={() => setModus('einrichten')}>Neu einrichten (mit GitHub-Schlüssel)</a> · <a onClick={onDemo}>Demo ansehen</a>
        </p>
      </div>
    );
  }
  if (modus === 'neu') return <NeuesPasswort name={resetParam.get('n') ?? ''} geheimnis={resetParam.get('g') ?? ''} onVerbinden={onVerbinden} zurueck={() => { history.replaceState(null, '', location.pathname); setModus('login'); }} />;
  if (modus === 'vergessen') return <PerEmail zurueck={() => setModus('login')} mitCode={() => setModus('code')} />;
  if (modus === 'code') return <Vergessen name={name} onVerbinden={onVerbinden} zurueck={() => setModus('login')} />;
  return <Einrichtung fehler={fehler} altToken={altToken} onVerbinden={onVerbinden} onDemo={onDemo} zurueck={() => setModus('login')} />;
}

function Einrichtung({ fehler, altToken, onVerbinden, onDemo, zurueck }: Props & { zurueck: () => void }) {
  const [v, setV] = useState<Verbindung>({ token: altToken ?? '', owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' });
  const [name, setName] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehlerLokal, setFehlerLokal] = useState<string>();
  const [warte, setWarte] = useState(false);
  const app = appRepo();

  return (
    <div class="einzeln">
      <Kopf />
      <form class="karte" onSubmit={async (e) => {
        e.preventDefault();
        setFehlerLokal(undefined);
        if (pw1.length < MIN_LAENGE) return setFehlerLokal(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen – am besten ein kleiner Satz, z. B. „Unser-Haus-am-See-2026“.`);
        if (pw1 !== pw2) return setFehlerLokal('Die beiden Passwörter stimmen nicht überein.');
        if (!name.trim()) return setFehlerLokal('Bitte einen Benutzernamen eingeben.');
        setWarte(true);
        try {
          let info;
          try { info = await new GitHubSpeicher(v).pruefen(); }
          catch (x) { throw new Error(/ungültig|abgelaufen/.test((x as Error).message) ? 'Dieser GitHub-Schlüssel ist ungültig oder abgelaufen. Bitte den Schlüssel neu kopieren (oder bei GitHub einen neuen erstellen, siehe unten) und einfügen.' : (x as Error).message); }
          if (!info.schreiben) throw new Error('Der GitHub-Schlüssel hat keine Schreibrechte auf „rechnungen-daten“ (bei GitHub unter Permissions → Contents „Read and write“ wählen).');
          // Für alle Geräte speichern – klappt das nicht (fehlende Rechte), trotzdem auf diesem Gerät anmelden
          let ueberall = true;
          try { await benutzerSpeichern(name, pw1, v); } catch { ueberall = false; }
          localStorage.setItem(NAME_KEY, name.trim());
          if (ueberall) geraetZuruecksetzen(); else await geraetEinrichten(v, pw1, name.trim());
          await onVerbinden(v, name.trim());
        } catch (x) { setFehlerLokal((x as Error).message); }
        setWarte(false);
      }}>
        <h2 style="margin-top:0">Anmeldung einrichten</h2>
        <p style="margin-top:0">Das macht ihr <b>nur ein einziges Mal</b>. Ein gemeinsamer Benutzer für euch beide reicht – danach meldet ihr euch nur noch mit <b>Benutzername und Passwort</b> an.</p>
        {(fehlerLokal || fehler) && <div class="meldung fehler">{fehlerLokal || fehler}</div>}
        <div class="raster">
          {!altToken && <div class="feld s6"><label>GitHub-Schlüssel (Token) *</label>
            <input type="password" value={v.token} onInput={(e) => setV({ ...v, token: (e.target as HTMLInputElement).value.trim() })} placeholder="github_pat_…" autoComplete="off" required /></div>}
          <div class="feld s6"><label>Benutzername *</label><input type="text" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder="z. B. Cani&Dani" autoComplete="username" autoCapitalize="none" required /></div>
          <div class="feld s3"><label>Passwort * (mind. {MIN_LAENGE} Zeichen)</label><input type="password" value={pw1} onInput={(e) => setPw1((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
          <div class="feld s3"><label>Passwort wiederholen *</label><input type="password" value={pw2} onInput={(e) => setPw2((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
        </div>
        <div class="leiste" style="margin:18px 0 0">
          <button class="knopf gross" disabled={warte}>{warte ? 'Einen Moment …' : 'Einrichten & anmelden'}</button>
          <button type="button" class="knopf zweit" onClick={zurueck}>Zurück zur Anmeldung</button>
          <button type="button" class="knopf zweit" onClick={onDemo}>Demo</button>
        </div>
      </form>
      {!altToken && (
        <div class="karte anleitung">
          <h2>Den GitHub-Schlüssel braucht ihr nur hier, einmalig</h2>
          <p><b>Ihr habt schon einen Schlüssel?</b> Dann nur erweitern: <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">github.com/settings/personal-access-tokens</a> → euren Schlüssel anklicken → <b>Edit</b> → bei „Repository access“ zusätzlich <code>{app.repo}</code> auswählen → <b>Update</b>. Der Schlüssel selbst bleibt gleich – ihr findet ihn in eurem Passwort-Manager oder erstellt einen neuen:</p>
          <ol>
            <li>Öffne <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a></li>
            <li><b>Token name:</b> <code>Finanzen Anmeldung</code> · <b>Expiration:</b> 1 Jahr</li>
            <li><b>Repository access:</b> „Only select repositories“ → <code>rechnungen-daten</code> <b>und</b> <code>{app.repo}</code></li>
            <li><b>Permissions:</b> <code>Contents</code>: <b>Read and write</b> · <code>Commit statuses</code>: <b>Read-only</b></li>
            <li>„Generate token“ klicken, den grünen Text kopieren und oben einfügen.</li>
          </ol>
          <p class="hilfe">Der Schlüssel wird mit eurem Passwort verschlüsselt (AES-256) und so in der App hinterlegt. Ohne euer Passwort kann ihn niemand lesen – deshalb bitte ein langes Passwort wählen.</p>
        </div>
      )}
    </div>
  );
}

/** Passwort vergessen: mit dem eigenen Wiederherstellungscode ein neues Passwort setzen – ohne Admin, ohne E-Mail. */
function Vergessen({ name: start, onVerbinden, zurueck }: { name: string; onVerbinden: Props['onVerbinden']; zurueck: () => void }) {
  const [name, setName] = useState(start);
  const [code, setCode] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState<string>();
  const [warte, setWarte] = useState(false);
  return (
    <div class="einzeln" style="max-width:440px;padding-top:8vh">
      <Kopf />
      <form class="karte" onSubmit={async (e) => {
        e.preventDefault(); setFehler(undefined);
        if (pw1 !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein.');
        setWarte(true);
        try {
          const v = await mitCodeNeuesPasswort(name, code, pw1);
          localStorage.setItem(NAME_KEY, name.trim());
          await onVerbinden(v, name.trim());
        } catch (x) { setFehler((x as Error).message); }
        setWarte(false);
      }}>
        <h2 style="margin-top:0">Passwort vergessen</h2>
        <p class="grau" style="margin:0 0 14px">Mit deinem Notfall-Code legst du selbst ein neues Passwort fest. Den Code hast du dir unter Einstellungen (Zahnrad oben rechts) erstellt und aufgeschrieben.</p>
        {fehler && <div class="meldung fehler">{fehler}</div>}
        <div class="feld"><label>Benutzername</label><input type="text" value={name} autoCapitalize="none" autoCorrect="off" spellcheck={false} onInput={(e) => setName((e.target as HTMLInputElement).value)} required /></div>
        <div class="feld" style="margin-top:12px"><label>Notfall-Code</label><input type="text" value={code} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" autoCapitalize="characters" autoCorrect="off" spellcheck={false} style="font-family:ui-monospace,monospace;letter-spacing:.05em" onInput={(e) => setCode((e.target as HTMLInputElement).value)} required /></div>
        <div class="feld" style="margin-top:12px"><label>Neues Passwort (mind. {MIN_LAENGE} Zeichen)</label><input type="password" value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} required /></div>
        <div class="feld" style="margin-top:12px"><label>Neues Passwort wiederholen</label><input type="password" value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} required /></div>
        <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Neues Passwort speichern'}</button>
      </form>
      <p class="hilfe" style="text-align:center;margin-top:18px"><a onClick={zurueck}>← Zurück zur Anmeldung</a></p>
      <p class="hilfe" style="text-align:center">Kein Code? Dann kann ein anderer Admin dich unter Einstellungen entfernen und neu anlegen.</p>
    </div>
  );
}

/** Passwort vergessen → E-Mail mit Link anfordern */
function PerEmail({ zurueck, mitCode }: { zurueck: () => void; mitCode: () => void }) {
  const [email, setEmail] = useState('');
  const [fehler, setFehler] = useState<string>();
  const [gesendet, setGesendet] = useState(false);
  const [warte, setWarte] = useState(false);
  return (
    <div class="einzeln" style="max-width:440px;padding-top:10vh">
      <Kopf />
      {gesendet ? (
        <div class="karte" style="text-align:center">
          <span class="pin-symbol" style="margin:0 auto 10px;width:52px;height:52px;border-radius:16px;display:grid;place-items:center">✉︎</span>
          <h2 style="margin:0 0 8px">Schau in dein Postfach</h2>
          <p class="grau" style="margin:0">Falls <b>{email.trim()}</b> bei uns hinterlegt ist, ist eine E-Mail mit einem Link unterwegs. Tipp darauf und leg ein neues Passwort fest.</p>
          <p class="hilfe" style="margin:14px 0 0">Nichts angekommen? Auch im Spam-Ordner nachsehen. Eine neue E-Mail gibt es frühestens nach 5 Minuten.</p>
        </div>
      ) : (
        <form class="karte" onSubmit={async (e) => {
          e.preventDefault(); setFehler(undefined); setWarte(true);
          try { await resetAnfordern(email); setGesendet(true); } catch (x) { setFehler((x as Error).message); }
          setWarte(false);
        }}>
          <h2 style="margin-top:0">Passwort vergessen?</h2>
          <p class="grau" style="margin:0 0 14px">Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.</p>
          {fehler && <div class="meldung fehler">{fehler}</div>}
          <div class="feld"><label>E-Mail-Adresse</label><input type="email" value={email} autoComplete="email" autoCapitalize="none" autoFocus onInput={(e) => setEmail((e.target as HTMLInputElement).value)} required /></div>
          <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Link per E-Mail senden'}</button>
        </form>
      )}
      <p class="hilfe" style="text-align:center;margin-top:18px"><a onClick={zurueck}>← Zurück zur Anmeldung</a> · <a onClick={mitCode}>Ich habe einen Notfall-Code</a></p>
    </div>
  );
}

/** Link aus der E-Mail: neues Passwort festlegen */
function NeuesPasswort({ name, geheimnis, onVerbinden, zurueck }: { name: string; geheimnis: string; onVerbinden: Props['onVerbinden']; zurueck: () => void }) {
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState<string>();
  const [warte, setWarte] = useState(false);
  return (
    <div class="einzeln" style="max-width:440px;padding-top:10vh">
      <Kopf />
      <form class="karte" onSubmit={async (e) => {
        e.preventDefault(); setFehler(undefined);
        if (pw1 !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein.');
        setWarte(true);
        try {
          const v = await resetEinloesen(name, geheimnis, pw1);
          await nachReset(name, v).catch(() => undefined); // Link wird damit ungültig
          localStorage.setItem(NAME_KEY, name.trim());
          history.replaceState(null, '', location.pathname);
          await onVerbinden(v, name.trim());
        } catch (x) { setFehler((x as Error).message); }
        setWarte(false);
      }}>
        <h2 style="margin-top:0">Neues Passwort für {name}</h2>
        {fehler && <div class="meldung fehler">{fehler}</div>}
        <div class="feld"><label>Neues Passwort (mind. {MIN_LAENGE} Zeichen)</label><input type="password" value={pw1} autoComplete="new-password" autoFocus onInput={(e) => setPw1((e.target as HTMLInputElement).value)} required /></div>
        <div class="feld" style="margin-top:12px"><label>Wiederholen</label><input type="password" value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} required /></div>
        <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Speichern & anmelden'}</button>
      </form>
      <p class="hilfe" style="text-align:center;margin-top:18px"><a onClick={zurueck}>← Zur Anmeldung</a></p>
    </div>
  );
}
