import { useState } from 'preact/hooks';
import { konto, type ServerIch } from '../speicher/server';
import { Passwort } from './passwort';

function Kopf() {
  return (
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:24px">
      <img class="app-symbol" src="./icon-192-cd.png" alt="" style="width:56px;height:56px;border-radius:15px" />
      <div><h1>C&amp;D Finanzen</h1><p class="unter">Zuhause, Firmen &amp; Privat</p></div>
    </div>
  );
}
const MIN = 10;
const KENNUNG = 'finanzen.kennung';

/** Anmelden · Registrieren · Ersteinrichtung – ganz normal mit E-Mail, Benutzername und Passwort. */
export function ServerAnmeldung({ eingerichtet, fehler, onFertig, onDemo }: { eingerichtet: boolean; fehler?: string; onFertig: (ich: ServerIch) => void; onDemo: () => void }) {
  const [modus, setModus] = useState<'anmelden' | 'registrieren' | 'vergessen' | 'einrichten'>(eingerichtet ? 'anmelden' : 'einrichten');
  const [kennung, setKennung] = useState(() => localStorage.getItem(KENNUNG) ?? '');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [meldung, setMeldung] = useState<string>();
  const [warte, setWarte] = useState(false);
  const wechsel = (m: typeof modus) => { setMeldung(undefined); setModus(m); };
  const los = async (fn: () => Promise<{ ich: ServerIch }>) => {
    setWarte(true); setMeldung(undefined);
    try { const r = await fn(); onFertig(r.ich); } catch (x) { setMeldung((x as Error).message); }
    setWarte(false);
  };
  // name/id + autocomplete: damit der Passwort-Manager (Google, Apple, Samsung) die Anmeldung erkennt und speichert
  const feld = (label: string, wert: string, setze: (v: string) => void, typ: 'text' | 'email' | 'password' = 'text', auto = 'off', name = auto) => (
    <div class="feld" style="margin-top:12px"><label for={`f-${name}`}>{label}</label>
      {typ === 'password'
        ? <Passwort id={`f-${name}`} name={name} value={wert} onInput={(e: Event) => setze((e.target as HTMLInputElement).value)} autoComplete={auto} required />
        : typ === 'email'
          ? <input id={`f-${name}`} name={name} type="email" value={wert} onInput={(e) => setze((e.target as HTMLInputElement).value)} autoComplete={auto} autoCapitalize="none" spellcheck={false} required />
          : <input id={`f-${name}`} name={name} type="text" value={wert} onInput={(e) => setze((e.target as HTMLInputElement).value)} autoComplete={auto} autoCapitalize="none" spellcheck={false} required />}
    </div>
  );
  /** Nach erfolgreicher Anmeldung dem Browser ausdrücklich anbieten, die Zugangsdaten zu speichern */
  const merken = async (id: string, passwort: string, anzeige?: string) => {
    try {
      const PC = (window as unknown as { PasswordCredential?: new (d: { id: string; password: string; name?: string }) => Credential }).PasswordCredential;
      if (PC && navigator.credentials?.store) await navigator.credentials.store(new PC({ id, password: passwort, name: anzeige }));
    } catch { /* Browser ohne diese Möglichkeit: dann hilft autocomplete */ }
  };
  const fehlerText = meldung || fehler;

  if (modus === 'anmelden') return (
    <div class="einzeln" style="max-width:440px;padding-top:10vh">
      <Kopf />
      <form class="karte" onSubmit={(e) => { e.preventDefault(); localStorage.setItem(KENNUNG, kennung.trim()); los(async () => { const r = await konto<{ ich: ServerIch }>('anmelden', { kennung, passwort: pw }); await merken(kennung.trim(), pw, r.ich.name); return r; }); }}>
        <h2 style="margin-top:0">Anmelden</h2>
        {fehlerText && <div class="meldung fehler">{fehlerText}</div>}
        {feld('E-Mail oder Benutzername', kennung, setKennung, 'text', 'username')}
        {feld('Passwort', pw, setPw, 'password', 'current-password')}
        <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : 'Anmelden'}</button>
        <p style="text-align:center;margin:14px 0 0"><a class="hilfe" onClick={() => wechsel('vergessen')}>Passwort vergessen?</a></p>
      </form>
      <div class="karte" style="margin-top:14px;text-align:center;padding:16px"><span class="grau">Noch kein Login?</span> <a onClick={() => wechsel('registrieren')}><b>Registrieren</b></a></div>
      <p class="hilfe" style="text-align:center;margin-top:14px"><a onClick={onDemo}>Demo ansehen</a></p>
    </div>
  );

  if (modus === 'vergessen') return (
    <div class="einzeln" style="max-width:440px;padding-top:10vh">
      <Kopf />
      <div class="karte">
        <h2 style="margin-top:0">Passwort vergessen?</h2>
        <p class="grau" style="margin:0 0 16px">Lass dir von deinem Partner einen <b>Einladungscode</b> geben (in der App: Zahnrad → „Person einladen“). Dann registrierst du dich damit einfach neu – mit <b>derselben E-Mail-Adresse</b> und einem neuen Passwort. Deine Daten bleiben alle erhalten.</p>
        <button type="button" class="knopf gross" style="width:100%;justify-content:center" onClick={() => wechsel('registrieren')}>Mit Einladungscode neu festlegen</button>
      </div>
      <p class="hilfe" style="text-align:center;margin-top:16px"><a onClick={() => wechsel('anmelden')}>← Zur Anmeldung</a></p>
    </div>
  );

  const ersteEinrichtung = modus === 'einrichten';
  return (
    <div class="einzeln" style="max-width:480px;padding-top:6vh">
      <Kopf />
      <form class="karte" onSubmit={(e) => {
        e.preventDefault();
        if (pw.length < MIN) return setMeldung(`Das Passwort braucht mindestens ${MIN} Zeichen.`);
        if (pw !== pw2) return setMeldung('Die beiden Passwörter stimmen nicht überein.');
        localStorage.setItem(KENNUNG, email.trim());
        los(async () => { const r = await (ersteEinrichtung ? konto<{ ich: ServerIch }>('einrichten', { email, name, passwort: pw, token }) : konto<{ ich: ServerIch }>('registrieren', { email, name, passwort: pw, code })); await merken(email.trim(), pw, r.ich.name); return r; });
      }}>
        <h2 style="margin-top:0">{ersteEinrichtung ? 'Willkommen – einmal einrichten' : 'Registrieren'}</h2>
        <p class="grau" style="margin:0 0 6px">{ersteEinrichtung ? 'Leg dein Login an. Danach meldet ihr euch nur noch mit E-Mail (oder Benutzername) und Passwort an.' : 'Leg dein eigenes Login an – mit dem Einladungscode, den du bekommen hast.'}</p>
        {fehlerText && <div class="meldung fehler">{fehlerText}</div>}
        {feld('E-Mail-Adresse', email, setEmail, 'email', 'email')}
        {feld('Benutzername', name, setName, 'text', 'nickname', 'benutzername')}
        {feld(`Passwort (mind. ${MIN} Zeichen)`, pw, setPw, 'password', 'new-password')}
        {feld('Passwort wiederholen', pw2, setPw2, 'password', 'new-password', 'passwort2')}
        {ersteEinrichtung
          ? <div class="schluessel-box"><b>Einmalig: Verbindung zu euren Daten</b><p>Füge hier ein letztes Mal den GitHub-Schlüssel ein. Er wird nur auf dem Server gespeichert – niemand muss ihn je wieder eingeben.</p>{feld('GitHub-Schlüssel', token, setToken, 'password', 'off', 'github')}</div>
          : feld('Einladungscode', code, setCode, 'text', 'one-time-code')}
        <button class="knopf gross" style="width:100%;justify-content:center;margin-top:18px" disabled={warte}>{warte ? 'Einen Moment …' : ersteEinrichtung ? 'Einrichten & anmelden' : 'Registrieren & anmelden'}</button>
      </form>
      <p class="hilfe" style="text-align:center;margin-top:16px">
        {!ersteEinrichtung && <a onClick={() => wechsel('anmelden')}>← Zur Anmeldung</a>}
        {!ersteEinrichtung && ' · '}<a onClick={onDemo}>Demo ansehen</a>
      </p>
    </div>
  );
}
