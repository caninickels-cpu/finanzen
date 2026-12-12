import { UmzugLink } from './umzug';
import { LOGIN_EMAIL } from '../kern/absender';
import { Passwort } from './passwort';
import { useEffect, useState } from 'preact/hooks';
import type { Verbindung } from '../speicher/github';
import { einrichten as geraetEinrichten, entsperren, geraetEingerichtet } from '../speicher/schloss';
import { GitHubSpeicher } from '../speicher/github';
import { anmelden, appRepo, einladungEinloesen, mailDienstLesen, MIN_LAENGE, mitCodeNeuesPasswort, registrieren, SCHLUESSEL_LINK, zugangLaden } from '../speicher/zugang';
import { Icon } from '../icons';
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
  const [modus, setModus] = useState<'login' | 'registrieren' | 'vergessen' | 'mail' | 'code' | 'neu'>(resetParam.get('g') ? 'neu' : altToken ? 'registrieren' : 'login');
  const [kennung, setKennung] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [passwort, setPasswort] = useState('');
  const [fehlerLokal, setFehlerLokal] = useState<string>();
  const [warte, setWarte] = useState(false);
  const [ersteEinrichtung, setErste] = useState(false);

  // Noch niemand registriert (und auf diesem Gerät nichts gespeichert)? Dann direkt zur Registrierung.
  useEffect(() => {
    zugangLaden().then(({ datei }) => {
      const leer = !datei || Object.keys(datei.benutzer).length === 0;
      setErste(leer);
      if (leer && !geraetEingerichtet() && modus === 'login') setModus('registrieren');
    }).catch(() => undefined);
  }, []);

  if (modus === 'login') {
    return (
      <div class="einzeln" style="max-width:440px;padding-top:10vh">
        <Kopf />
        <UmzugLink />
        <form class="karte" onSubmit={async (e) => {
          e.preventDefault();
          setWarte(true); setFehlerLokal(undefined);
          try {
            let v: Verbindung & { person?: string };
            try {
              v = await anmelden(kennung, passwort);
            } catch (x) {
              // Login, das nur auf diesem Gerät gespeichert ist
              if (!geraetEingerichtet()) throw x;
              try { v = (await entsperren(passwort)).v; } catch { throw new Error('Benutzername/E-Mail oder Passwort ist falsch.'); }
            }
            const person = v.person || kennung.trim();
            localStorage.setItem(NAME_KEY, person);
            if (kennung.includes('@')) localStorage.setItem(LOGIN_EMAIL, kennung.trim().toLowerCase()); else localStorage.removeItem(LOGIN_EMAIL);
            await onVerbinden(v, person);
          } catch (x) { setFehlerLokal((x as Error).message.replace('Benutzername oder Passwort ist falsch.', 'Benutzername/E-Mail oder Passwort ist falsch.')); }
          setWarte(false);
        }}>
          <h2 style="margin-top:0">Anmelden</h2>
          {(fehlerLokal || fehler) && <div class="meldung fehler">{fehlerLokal || fehler}</div>}
          <div class="feld"><label>Benutzername oder E-Mail</label>
            <input type="text" value={kennung} onInput={(e) => setKennung((e.target as HTMLInputElement).value)} autoFocus={!kennung} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellcheck={false} required /></div>
          <div class="feld" style="margin-top:14px"><label>Passwort</label>
            <Passwort value={passwort} onInput={(e) => setPasswort((e.target as HTMLInputElement).value)} autoFocus={!!kennung} autoComplete="current-password" required /></div>
          <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Anmelden'}</button>
          <p style="text-align:center;margin:14px 0 0"><a class="hilfe" onClick={() => setModus('vergessen')}>Passwort vergessen?</a></p>
        </form>
        <div class="karte" style="margin-top:14px;text-align:center;padding:16px">
          <span class="grau">Noch kein Login?</span> <a onClick={() => setModus('registrieren')}><b>Registrieren</b></a>
        </div>
        <p class="hilfe" style="text-align:center;margin-top:14px"><a onClick={onDemo}>Demo ansehen</a></p>
      </div>
    );
  }
  if (modus === 'neu') return <NeuesPasswort name={resetParam.get('n') ?? ''} geheimnis={resetParam.get('g') ?? ''} onVerbinden={onVerbinden} zurueck={() => { history.replaceState(null, '', location.pathname); setModus('login'); }} />;
  if (modus === 'vergessen') return <VergessenWahl zurueck={() => setModus('login')} registrieren={() => setModus('registrieren')} mail={() => setModus('mail')} code={() => setModus('code')} />;
  if (modus === 'mail') return <PerEmail zurueck={() => setModus('login')} mitCode={() => setModus('code')} />;
  if (modus === 'code') return <Vergessen name={kennung} onVerbinden={onVerbinden} zurueck={() => setModus('login')} />;
  return <Registrieren erste={ersteEinrichtung} altToken={altToken} fehler={fehler} onVerbinden={onVerbinden} onDemo={onDemo} zurueck={() => setModus('login')} />;
}

/** Registrieren: E-Mail, Benutzername, Passwort – plus Einladungscode (bzw. beim allerersten Mal der GitHub-Schlüssel) */
function Registrieren({ erste, altToken, fehler, onVerbinden, onDemo, zurueck }: { erste: boolean; altToken?: string; fehler?: string; onVerbinden: Props['onVerbinden']; onDemo: () => void; zurueck: () => void }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState(altToken ?? '');
  const [mitSchluessel, setMitSchluessel] = useState(erste);
  const [fehlerLokal, setFehlerLokal] = useState<string>();
  const [warte, setWarte] = useState(false);
  useEffect(() => { if (erste) setMitSchluessel(true); }, [erste]);
  const app = appRepo();

  return (
    <div class="einzeln" style="max-width:480px;padding-top:6vh">
      <Kopf />
      <form class="karte" onSubmit={async (e) => {
        e.preventDefault(); setFehlerLokal(undefined);
        if (pw1.length < MIN_LAENGE) return setFehlerLokal(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen – am besten ein kleiner Satz, z. B. „Unser-Haus-am-See“.`);
        if (pw1 !== pw2) return setFehlerLokal('Die beiden Passwörter stimmen nicht überein.');
        setWarte(true);
        try {
          let v: Verbindung;
          if (mitSchluessel) {
            v = { token: token.trim(), owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' };
            let info;
            try { info = await new GitHubSpeicher(v).pruefen(); }
            catch (x) { throw new Error(/ungültig|abgelaufen/.test((x as Error).message) ? 'Dieser GitHub-Schlüssel funktioniert nicht (ungültig oder abgelaufen). Bitte mit dem Knopf unten einen neuen erstellen.' : 'Mit diesem Schlüssel kommt die App nicht an eure Daten. Beim Erstellen „Only select repositories“ wählen und rechnungen-daten und finanzen anhaken.'); }
            if (!info.schreiben) throw new Error('Der Schlüssel darf nichts speichern. Bei „Permissions“ → „Contents“ bitte „Read and write“ wählen.');
          } else {
            v = await einladungEinloesen(code);
          }
          try {
            await registrieren(email, name, pw1, v, !mitSchluessel);
          } catch (x) {
            if (/darf noch nicht/.test((x as Error).message)) throw new Error(`Der Schlüssel darf noch nicht in „${app.repo}“ speichern. Bitte einen neuen Schlüssel mit dem Knopf unten erstellen und dabei rechnungen-daten UND ${app.repo} anhaken.`);
            throw x;
          }
          localStorage.setItem(NAME_KEY, name.trim());
          localStorage.setItem('finanzen.registriert', JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase() }));
          localStorage.setItem(LOGIN_EMAIL, email.trim().toLowerCase());
          await geraetEinrichten(v, pw1, name.trim()); // zusätzlich auf diesem Gerät
          await onVerbinden(v, name.trim());
        } catch (x) { setFehlerLokal((x as Error).message); }
        setWarte(false);
      }}>
        <h2 style="margin-top:0">Registrieren</h2>
        <p class="grau" style="margin:0 0 14px">Leg dein eigenes Login an. Danach meldest du dich auf jedem Gerät mit Benutzername (oder E-Mail) und Passwort an.</p>
        {(fehlerLokal || fehler) && <div class="meldung fehler">{fehlerLokal || fehler}</div>}
        <div class="feld"><label>E-Mail-Adresse</label><input type="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} autoComplete="email" autoCapitalize="none" required /></div>
        <div class="feld" style="margin-top:12px"><label>Benutzername</label><input type="text" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder="z. B. Carsten" autoComplete="username" autoCapitalize="none" required /></div>
        <div class="feld" style="margin-top:12px"><label>Passwort (mind. {MIN_LAENGE} Zeichen)</label><Passwort value={pw1} onInput={(e) => setPw1((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
        <div class="feld" style="margin-top:12px"><label>Passwort wiederholen</label><Passwort value={pw2} onInput={(e) => setPw2((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
        {!mitSchluessel ? (
          <>
            <div class="feld" style="margin-top:12px"><label>Einladungscode</label><input type="text" value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value)} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" required /></div>
            <p class="hilfe" style="margin:6px 0 0">Den Code bekommst du von jemandem, der schon angemeldet ist: Einstellungen (Zahnrad) → „Person einladen“.</p>
          </>
        ) : (
          <div class="schluessel-box">
            <b>{erste ? 'Allererste Anmeldung: einmal mit GitHub verbinden' : 'Mit GitHub-Schlüssel registrieren'}</b>
            <ol class="schritte">
              <li>Auf <b>„Schlüssel bei GitHub erstellen“</b> tippen – Name, Rechte und „läuft nie ab“ sind schon ausgefüllt. Bei <b>Expiration</b> muss <b>„No expiration“</b> stehen.</li>
              <li>Bei <b>Repository access</b> „Only select repositories“ wählen und <b>rechnungen-daten</b> und <b>{app.repo}</b> anhaken.</li>
              <li>Ganz unten <b>Generate token</b> tippen, den Schlüssel kopieren und hier einfügen.</li>
            </ol>
            <a class="knopf zweit" href={SCHLUESSEL_LINK} target="_blank" rel="noopener" style="width:100%;justify-content:center">Schlüssel bei GitHub erstellen <Icon n="pfeil" groesse={16} /></a>
            <div class="feld" style="margin-top:12px"><label>GitHub-Schlüssel</label><Passwort value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value.trim())} placeholder="github_pat_…" autoComplete="off" required /></div>
          </div>
        )}
        <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Registrieren & anmelden'}</button>
      </form>
      <p class="hilfe" style="text-align:center;margin-top:16px">
        <a onClick={zurueck}>← Zur Anmeldung</a>
        {!erste && <> · <a onClick={() => setMitSchluessel(!mitSchluessel)}>{mitSchluessel ? 'Ich habe einen Einladungscode' : 'Ohne Code, mit GitHub-Schlüssel'}</a></>}
        {' · '}<a onClick={onDemo}>Demo ansehen</a>
      </p>
    </div>
  );
}

/** Passwort vergessen: einfache Wahl */
function VergessenWahl({ zurueck, registrieren, mail, code }: { zurueck: () => void; registrieren: () => void; mail: () => void; code: () => void }) {
  const [mailDa, setMailDa] = useState(false);
  useEffect(() => { mailDienstLesen().then((u) => setMailDa(!!u)).catch(() => undefined); }, []);
  return (
    <div class="einzeln" style="max-width:440px;padding-top:10vh">
      <Kopf />
      <div class="karte">
        <h2 style="margin-top:0">Passwort vergessen?</h2>
        <p class="grau" style="margin:0 0 16px">Lass dir von deinem Partner einen <b>Einladungscode</b> geben (in der App: Zahnrad → „Person einladen“). Damit registrierst du dich neu – mit deinem Benutzernamen, deiner E-Mail und einem neuen Passwort.</p>
        <button type="button" class="knopf gross" style="width:100%;justify-content:center" onClick={registrieren}>Mit Einladungscode neu festlegen</button>
        {mailDa && <button type="button" class="knopf zweit" style="width:100%;justify-content:center;margin-top:10px" onClick={mail}>Link per E-Mail schicken</button>}
      </div>
      <p class="hilfe" style="text-align:center;margin-top:16px"><a onClick={zurueck}>← Zur Anmeldung</a> · <a onClick={code}>Ich habe einen Notfall-Code</a></p>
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
        <div class="feld" style="margin-top:12px"><label>Neues Passwort (mind. {MIN_LAENGE} Zeichen)</label><Passwort value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} required /></div>
        <div class="feld" style="margin-top:12px"><label>Neues Passwort wiederholen</label><Passwort value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} required /></div>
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
        <div class="feld"><label>Neues Passwort (mind. {MIN_LAENGE} Zeichen)</label><Passwort value={pw1} autoComplete="new-password" autoFocus onInput={(e) => setPw1((e.target as HTMLInputElement).value)} required /></div>
        <div class="feld" style="margin-top:12px"><label>Wiederholen</label><Passwort value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} required /></div>
        <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Speichern & anmelden'}</button>
      </form>
      <p class="hilfe" style="text-align:center;margin-top:18px"><a onClick={zurueck}>← Zur Anmeldung</a></p>
    </div>
  );
}
