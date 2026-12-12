import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { GitHubSpeicher, SERVER_TOKEN } from '../speicher/github';
import { konto, NEUE_ADRESSE, serverStatus } from '../speicher/server';
import { Passwort } from './passwort';

/** Hinweis in der alten App (GitHub Pages): auf die neue Web-Adresse mit normalem Login umziehen. */
export function UmzugKarte() {
  const { daten } = useApp();
  const [eingerichtet, setEingerichtet] = useState<boolean>();
  const [email, setEmail] = useState(localStorage.getItem('finanzen.email') ?? '');
  const [name, setName] = useState(localStorage.getItem('finanzen.benutzer') ?? '');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState<string>(); const [warte, setWarte] = useState(false);
  const alt = daten.gh instanceof GitHubSpeicher && daten.gh.v.token !== SERVER_TOKEN && location.hostname.endsWith('github.io');
  useEffect(() => { if (alt) serverStatus(NEUE_ADRESSE).then((s) => setEingerichtet(!!s?.eingerichtet)).catch(() => undefined); }, []);
  if (!alt || eingerichtet === undefined) return null;
  if (eingerichtet) return (
    <a class="karte umzug-karte" href={NEUE_ADRESSE}>
      <b>C&amp;D Finanzen hat eine neue Adresse</b>
      <span>Dort meldet ihr euch ganz normal mit E-Mail und Passwort an. Hier tippen →</span>
    </a>
  );
  return (
    <form class="karte umzug-karte" onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      if (pw.length < 10) return setFehler('Das Passwort braucht mindestens 10 Zeichen.');
      if (pw !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein.');
      setWarte(true);
      try {
        await konto('einrichten', { email, name, passwort: pw, token: (daten.gh as GitHubSpeicher).v.token }, NEUE_ADRESSE);
        location.href = NEUE_ADRESSE;
      } catch (x) { setFehler((x as Error).message); }
      setWarte(false);
    }}>
      <b>Nie wieder GitHub-Schlüssel: auf die neue Adresse umziehen</b>
      <span>Leg einmal dein Login an (E-Mail, Benutzername, Passwort). Den Schlüssel übernimmt die App automatisch – danach meldet ihr euch auf {NEUE_ADRESSE.replace('https://', '')} nur noch normal an.</span>
      {fehler && <div class="meldung fehler" style="margin-top:10px">{fehler}</div>}
      <div class="feld" style="margin-top:12px"><label>E-Mail-Adresse</label><input type="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} autoComplete="email" autoCapitalize="none" required /></div>
      <div class="feld" style="margin-top:10px"><label>Benutzername</label><input type="text" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} autoComplete="username" autoCapitalize="none" required /></div>
      <div class="feld" style="margin-top:10px"><label>Neues Passwort (mind. 10 Zeichen)</label><Passwort value={pw} onInput={(e: Event) => setPw((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
      <div class="feld" style="margin-top:10px"><label>Passwort wiederholen</label><Passwort value={pw2} onInput={(e: Event) => setPw2((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:14px" disabled={warte}>{warte ? 'Einen Moment …' : 'Umziehen & anmelden'}</button>
    </form>
  );
}

/** Auf der alten Anmeldeseite: Hinweis auf die neue Adresse */
export function UmzugLink() {
  const [da, setDa] = useState(false);
  useEffect(() => { if (location.hostname.endsWith('github.io')) serverStatus(NEUE_ADRESSE).then((s) => setDa(!!s?.eingerichtet)).catch(() => undefined); }, []);
  if (!da) return null;
  return <a class="karte umzug-karte" href={NEUE_ADRESSE}><b>C&amp;D Finanzen ist umgezogen</b><span>Hier tippen – dort meldet ihr euch ganz normal mit E-Mail und Passwort an.</span></a>;
}
