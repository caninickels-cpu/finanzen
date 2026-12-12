import { LOGIN_EMAIL } from '../kern/absender';
import { Passwort } from './passwort';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { GitHubSpeicher, SERVER_TOKEN } from '../speicher/github';
import { ServerEinstellungen } from './zugang_server';
import { sitzungVergessen } from '../speicher/sitzung';
import { anmelden, benutzerEntfernen, benutzerSpeichern, benutzerVorhanden, codeErzeugen, codeSpeichern, einladungAktiv, einladungscodeErzeugen, einladungSetzen, MIN_LAENGE, registrieren, SCHLUESSEL_LINK } from '../speicher/zugang';
import { sitzungMerken } from '../speicher/sitzung';
import type { Verbindung } from '../speicher/github';
import { Icon, type IconName } from '../icons';
import { BENUTZER_DATEI, DIENST_DATEI, dienstEinrichten, emailEntfernen, emailGueltig, emailHinterlegen, MAIL_SKRIPT, type BenutzerInfo, type DienstInfo } from '../speicher/mailreset';
import type { Daten } from '../speicher/daten';

const ICH = () => localStorage.getItem('finanzen.benutzer') ?? '';
const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
type Fenster = '' | 'neu' | 'pw' | 'weg' | 'code' | 'mail' | 'dienst' | 'einladen';
export const mailMerker = (name: string) => `finanzen.mail.${name.trim().toLowerCase()}`;

/** Benutzerliste im Daten-Repository pflegen (nur Admins dürfen schreiben) */
async function listeSetzen(daten: Daten, b: BenutzerInfo | { name: string; weg: true }) {
  if (daten.nurLesen) return;
  await daten.einstellungAendern<BenutzerInfo[]>(BENUTZER_DATEI, `Benutzer: ${b.name}`, (alt) => {
    const l = (alt ?? []).filter((x) => !gleich(x.name, b.name));
    return 'weg' in b ? l : [...l, b].sort((x, y) => x.name.localeCompare(y.name, 'de'));
  });
}
export const codeMerker = (name: string) => `finanzen.code.${name.trim().toLowerCase()}`;

/** App-Einstellungen: aufgebaut wie die Einstellungen am iPhone – Gruppen mit Zeilen, jede Aktion in einem eigenen Fenster. */
export function ZugangSeite() {
  const { daten } = useApp();
  if (daten.gh.v.token === SERVER_TOKEN) return <ServerEinstellungen />;
  return <ZugangAlt />;
}

function ZugangAlt() {
  const { daten } = useApp();
  const gh = daten.gh instanceof GitHubSpeicher ? daten.gh : undefined;
  const admin = !daten.nurLesen;
  const ich = ICH() || (daten.benutzer === 'demo' ? 'Demo' : '–');
  const [fenster, setFenster] = useState<Fenster>('');
  const [eingetragen, setEingetragen] = useState<boolean>();
  const [liste, setListe] = useState<BenutzerInfo[]>([]);
  const listeLaden = () => { daten.einstellungLesen<BenutzerInfo[]>(BENUTZER_DATEI).then((l) => setListe(l ?? [])).catch(() => undefined); };
  const meine = liste.find((b) => gleich(b.name, ich));
  useEffect(() => { listeLaden(); if (gh) benutzerVorhanden(ich).then(setEingetragen).catch(() => undefined); }, []);
  const zu = () => setFenster('');

  return (
    <div class="einzeln einstellungen-app">
      <div class="profil">
        <span class="avatar">{ich.slice(0, 1).toUpperCase()}</span>
        <span class="mitte"><b>{ich}</b><span class="grau klein">{meine?.email ?? (eingetragen === false ? 'Login gilt nur auf diesem Gerät' : '')}</span></span>
        <span class={`rolle-chip ${admin ? 'admin' : ''}`}>{admin ? 'Admin' : 'Betrachter'}</span>
      </div>

      {gh && eingetragen === false && <LoginFuerAlle gh={gh} ich={ich} fertig={() => { setEingetragen(true); listeLaden(); }} />}

      <h2 class="abschnitt">Benutzer</h2>
      <div class={`admin-kacheln ${admin ? 'drei' : 'zwei'}`}>
        {admin && <Kachel icon="plus" titel="Person einladen" text="Code zum Registrieren" aus={!gh || eingetragen === false} onClick={() => setFenster('einladen')} />}
        <Kachel icon="schloss" titel="Passwort ändern" text="Für dich selbst" aus={!gh || eingetragen === false} onClick={() => setFenster('pw')} />
        {admin && <Kachel icon="kreuz" titel="Benutzer entfernen" text={liste.length ? `${liste.length} registriert` : 'Zugang löschen'} aus={!gh || eingetragen === false} onClick={() => setFenster('weg')} />}
      </div>
      {liste.length > 0 && <div class="benutzer-liste">{liste.map((b) => <span class="benutzer-chip"><b>{b.name}</b>{b.email ? ` · ${b.email}` : ''}</span>)}</div>}
      {!gh && <p class="hilfe" style="text-align:center">Im Demo-Modus lassen sich keine Benutzer verwalten.</p>}

      <div class="admin-fuss">
        <button type="button" class="knopf zweit" onClick={async () => { await sitzungVergessen(); location.reload(); }}><Icon n="schloss" groesse={16} /> Abmelden</button>
        <a class="knopf text" href="#/">Zur Startseite</a>
      </div>

      {gh && fenster === 'einladen' && <Blatt titel="Person einladen" zu={zu}><Einladen gh={gh} /></Blatt>}
      {gh && fenster === 'pw' && <Blatt titel={`Passwort ändern – ${ich}`} zu={zu}><PasswortAendern gh={gh} email={meine?.email} fertig={zu} /></Blatt>}
      {gh && fenster === 'weg' && <Blatt titel="Benutzer entfernen" zu={zu}><BenutzerEntfernen gh={gh} liste={liste} fertig={() => { zu(); listeLaden(); }} /></Blatt>}
    </div>
  );
}

/** Einladungscode erstellen: damit registriert sich eine weitere Person selbst (E-Mail, Benutzername, Passwort). */
function Einladen({ gh }: { gh: GitHubSpeicher }) {
  const { aktion, melde } = useApp();
  const [aktiv, setAktiv] = useState<boolean>();
  const [code, setCode] = useState<string>();
  useEffect(() => { einladungAktiv().then(setAktiv).catch(() => setAktiv(false)); }, []);
  const adresse = `${location.origin}${location.pathname}`;
  const text = (c: string) => `Hier kannst du dich für C&D Finanzen registrieren: ${adresse} → „Registrieren“ antippen. Einladungscode: ${c}`;
  if (code) return (
    <div>
      <p style="margin:0 0 12px">Gib diesen Code der Person, die du einladen willst:</p>
      <div class="code-anzeige">{code}</div>
      <div class="leiste" style="margin-top:12px;gap:10px">
        <button type="button" class="knopf zweit" style="flex:1;justify-content:center" onClick={() => navigator.clipboard?.writeText(text(code)).then(() => melde('ok', 'Einladung kopiert – z. B. per WhatsApp schicken.'), () => undefined)}><Icon n="kopie" groesse={16} /> Einladung kopieren</button>
        {'share' in navigator && <button type="button" class="knopf zweit" style="flex:1;justify-content:center" onClick={() => navigator.share({ text: text(code) }).catch(() => undefined)}><Icon n="pfeil" groesse={16} /> Teilen</button>}
      </div>
      <p class="grau" style="margin:14px 0 0;font-size:13.5px">So geht’s für die andere Person: App öffnen → „Registrieren“ → E-Mail, Benutzername, Passwort und diesen Code eingeben. Der Code gilt, bis du einen neuen erstellst oder ihn löschst.</p>
    </div>
  );
  return (
    <div>
      <p style="margin:0 0 14px">Mit einem Einladungscode legt sich eine weitere Person ihr <b>eigenes Login</b> an – mit E-Mail, Benutzername und Passwort. Sie hat danach vollen Zugriff.</p>
      {aktiv && <p class="grau" style="margin:0 0 14px;font-size:14px">Es gibt schon einen Code. Er wird aus Sicherheitsgründen nur einmal angezeigt – erstell einfach einen neuen, der alte gilt dann nicht mehr.</p>}
      <button type="button" class="knopf gross" style="width:100%;justify-content:center" onClick={async () => {
        const c = einladungscodeErzeugen();
        if (await aktion('Erstelle Code …', async () => { await einladungSetzen(c, gh.v); return true; })) setCode(c);
      }}>{aktiv ? 'Neuen Code erstellen' : 'Code erstellen'}</button>
      {aktiv && <button type="button" class="knopf text" style="width:100%;justify-content:center;margin-top:8px" onClick={async () => {
        if (await aktion('Lösche Code …', async () => { await einladungSetzen(null, gh.v); return true; })) { setAktiv(false); melde('ok', 'Code gelöscht – damit kann sich niemand mehr registrieren.'); }
      }}>Code löschen</button>}
    </div>
  );
}

/** Login gilt bisher nur auf diesem Gerät → eigenes Login (E-Mail, Benutzername, Passwort) für alle Geräte anlegen */
function LoginFuerAlle({ gh, ich, fertig }: { gh: GitHubSpeicher; ich: string; fertig: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [email, setEmail] = useState('');
  const [name, setName] = useState(ich && ich !== '–' ? ich : '');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [token, setToken] = useState('');
  const [brauchtSchluessel, setBrauchtSchluessel] = useState(false);
  const [fehler, setFehler] = useState<string>();
  return (
    <form class="karte einrichten-karte" onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      if (pw1 !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein.');
      let msg: string | undefined;
      const ok = await aktion('Speichere Login …', async () => {
        try {
          let v: Verbindung = gh.v;
          if (brauchtSchluessel) {
            v = { ...gh.v, token: token.trim() };
            const info = await new GitHubSpeicher(v).pruefen().catch(() => { throw new Error('Dieser Schlüssel funktioniert nicht. Bitte neu kopieren und einfügen.'); });
            if (!info.schreiben) throw new Error('Der Schlüssel darf nichts speichern – bei „Contents“ bitte „Read and write“ wählen.');
          }
          await registrieren(email, name, pw1, v, true);
          if (brauchtSchluessel) { gh.v.token = v.token; await sitzungMerken(gh.v, name.trim()); }
          await daten.einstellungAendern<BenutzerInfo[]>(BENUTZER_DATEI, `Benutzer: ${name.trim()}`, (alt) => [...(alt ?? []).filter((x) => !gleich(x.name, name)), { name: name.trim(), email: email.trim().toLowerCase(), rolle: 'admin' as const }]);
          return true;
        } catch (x) {
          msg = (x as Error).message;
          if (/darf noch nicht/.test(msg)) { setBrauchtSchluessel(true); msg = undefined; }
          throw x;
        }
      });
      if (ok) { localStorage.setItem('finanzen.benutzer', name.trim()); localStorage.setItem(LOGIN_EMAIL, email.trim().toLowerCase()); melde('ok', 'Gespeichert – ab jetzt meldest du dich auf jedem Gerät mit Benutzername oder E-Mail an.'); fertig(); } else setFehler(msg);
    }}>
      <h2 style="margin:0 0 6px">Dein Login für alle Geräte</h2>
      <p class="grau" style="margin:0 0 12px">Bisher bist du nur auf diesem Gerät angemeldet. Leg einmal dein Login an – dann klappt die Anmeldung überall.</p>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld"><label>E-Mail-Adresse</label><input type="email" value={email} autoCapitalize="none" autoComplete="email" onInput={(e) => setEmail((e.target as HTMLInputElement).value)} required /></div>
      <div class="feld" style="margin-top:10px"><label>Benutzername</label><input type="text" value={name} autoCapitalize="none" autoComplete="username" onInput={(e) => setName((e.target as HTMLInputElement).value)} required /></div>
      <div class="feld" style="margin-top:10px"><label>Passwort (mind. {MIN_LAENGE} Zeichen)</label><Passwort value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} required /></div>
      <div class="feld" style="margin-top:10px"><label>Passwort wiederholen</label><Passwort value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} required /></div>
      {brauchtSchluessel && (
        <div class="schluessel-box">
          <b>Einmal noch: neuer GitHub-Schlüssel</b>
          <p>Dein bisheriger Schlüssel darf das Login nicht speichern. Erstell einmal einen neuen – das dauert eine Minute und ist danach nie wieder nötig.</p>
          <ol class="schritte">
            <li>Auf <b>„Schlüssel bei GitHub erstellen“</b> tippen – Name, Rechte und „läuft nie ab“ sind schon ausgefüllt. Bei <b>Expiration</b> muss <b>„No expiration“</b> stehen.</li>
            <li>Bei <b>Repository access</b> „Only select repositories“ wählen und <b>rechnungen-daten</b> und <b>finanzen</b> anhaken.</li>
            <li>Ganz unten <b>Generate token</b>, Schlüssel kopieren, hier einfügen und speichern.</li>
          </ol>
          <a class="knopf zweit" href={SCHLUESSEL_LINK} target="_blank" rel="noopener" style="width:100%;justify-content:center">Schlüssel bei GitHub erstellen <Icon n="pfeil" groesse={16} /></a>
          <div class="feld" style="margin-top:12px"><label>Neuer GitHub-Schlüssel</label><Passwort value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value.trim())} placeholder="github_pat_…" autoComplete="off" required /></div>
        </div>
      )}
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Speichern</button>
    </form>
  );
}

function Kachel({ icon, titel, text, warn, aus, onClick }: { icon: IconName; titel: string; text: string; warn?: boolean; aus?: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`admin-kachel ${warn ? 'warn' : ''}`} disabled={aus} onClick={onClick}>
      <span class="symbol"><Icon n={icon} groesse={22} /></span>
      <b>{titel}</b>
      <span class="text">{text}</span>
    </button>
  );
}

function Blatt({ titel, zu, children }: { titel: string; zu: () => void; children: ComponentChildren }) {
  return (
    <>
      <div class="schleier an" style="z-index:60" onClick={zu} />
      <div class="fenster">
        <span class="griff" />
        <div class="leiste" style="margin:0 0 12px;align-items:center"><h2 style="margin:0">{titel}</h2>
          <button type="button" class="weg rechts" onClick={zu} aria-label="Schließen"><Icon n="kreuz" groesse={18} /></button></div>
        {children}
      </div>
    </>
  );
}

function NeuerBenutzer({ gh, dienst, fertig }: { gh: GitHubSpeicher; dienst?: DienstInfo; fertig: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [rolle, setRolle] = useState<'admin' | 'betrachter'>('admin');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState<string>();
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      if (!name.trim()) return setFehler('Bitte einen Benutzernamen eingeben.');
      if (pw1.length < MIN_LAENGE) return setFehler(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
      if (pw1 !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein.');
      if (email.trim() && !emailGueltig(email)) return setFehler('Bitte eine gültige E-Mail-Adresse eingeben.');
      let msg: string | undefined;
      const ok = await aktion('Lege Benutzer an …', async () => {
        try {
          // Sicherheitsnetz: einen vorhandenen Benutzer hier nie überschreiben
          if (await benutzerVorhanden(name)) throw new Error(`Den Benutzer „${name.trim()}“ gibt es schon.`);
          await benutzerSpeichern(name, pw1, { ...gh.v, rolle });
          if (email.trim() && dienst) await emailHinterlegen(name, email, { ...gh.v, rolle }, dienst);
          await listeSetzen(daten, { name: name.trim(), email: email.trim().toLowerCase() || undefined, rolle });
          return true;
        } catch (x) { msg = (x as Error).message; throw x; }
      });
      if (ok) { melde('ok', `${rolle === 'admin' ? 'Admin' : 'Betrachter'} „${name.trim()}“ angelegt – Anmeldung unter caninickels-cpu.github.io/finanzen`); fertig(); } else setFehler(msg);
    }}>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld"><label>Benutzername</label><input type="text" value={name} placeholder="z. B. Dani" autoComplete="off" autoCapitalize="none" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
      <div class="feld" style="margin-top:12px"><label>E-Mail{dienst ? '' : ' (optional)'}</label><input type="email" value={email} placeholder="z. B. dani@beispiel.de" autoComplete="off" autoCapitalize="none" onInput={(e) => setEmail((e.target as HTMLInputElement).value)} />
        <span class="hilfe">{dienst ? 'Damit kann sie/er das Passwort selbst per E-Mail zurücksetzen.' : 'Wird für „Passwort vergessen“ genutzt, sobald der E-Mail-Versand eingerichtet ist.'}</span></div>
      <div class="feld" style="margin-top:12px"><label>Rolle</label>
        <div class="rollen">
          <button type="button" class={rolle === 'admin' ? 'aktiv' : ''} onClick={() => setRolle('admin')}><b>Admin</b><span>Darf alles – auch Einstellungen und Benutzer</span></button>
          <button type="button" class={rolle === 'betrachter' ? 'aktiv' : ''} onClick={() => setRolle('betrachter')}><b>Betrachter</b><span>Sieht alles, ändert nichts</span></button>
        </div></div>
      <div class="raster" style="margin-top:12px">
        <div class="feld s3"><label>Passwort (mind. {MIN_LAENGE} Zeichen)</label><Passwort value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s3"><label>Wiederholen</label><Passwort value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} /></div>
      </div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Benutzer anlegen</button>
    </form>
  );
}

function PasswortAendern({ gh, email, fertig }: { gh: GitHubSpeicher; email?: string; fertig: () => void }) {
  const { aktion, melde } = useApp();
  const ich = ICH();
  const [alt, setAlt] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState<string>();
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      if (pw1.length < MIN_LAENGE) return setFehler(`Das neue Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
      if (pw1 !== pw2) return setFehler('Die beiden neuen Passwörter stimmen nicht überein.');
      let msg: string | undefined;
      const ok = await aktion('Ändere Passwort …', async () => {
        try { await anmelden(ich, alt); await benutzerSpeichern(ich, pw1, gh.v, email); return true; }
        catch (x) { msg = (x as Error).message.includes('falsch') ? 'Das bisherige Passwort ist falsch.' : (x as Error).message; throw x; }
      });
      if (ok) { melde('ok', 'Passwort geändert – gilt ab sofort auf allen Geräten.'); fertig(); } else setFehler(msg);
    }}>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld"><label>Bisheriges Passwort</label><Passwort value={alt} autoComplete="current-password" onInput={(e) => setAlt((e.target as HTMLInputElement).value)} /></div>
      <div class="raster" style="margin-top:12px">
        <div class="feld s3"><label>Neues Passwort</label><Passwort value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s3"><label>Wiederholen</label><Passwort value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} /></div>
      </div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Passwort ändern</button>
    </form>
  );
}

function BenutzerEntfernen({ gh, liste, dienst, fertig }: { gh: GitHubSpeicher; liste: BenutzerInfo[]; dienst?: DienstInfo; fertig: () => void }) {
  const emailVon = (n: string) => liste.find((b) => gleich(b.name, n))?.email;
  const { daten, aktion, melde } = useApp();
  const [name, setName] = useState('');
  return (
    <div>
      <p class="grau" style="margin:0 0 12px">Der Benutzer kann sich danach nicht mehr anmelden. Alle Daten bleiben vollständig erhalten.</p>
      {liste.filter((b) => !gleich(b.name, ICH())).length > 0 && <div class="segment chips" style="margin-bottom:10px">{liste.filter((b) => !gleich(b.name, ICH())).map((b) => <a class={gleich(name, b.name) ? 'aktiv' : ''} onClick={() => setName(b.name)}>{b.name}</a>)}</div>}
      <div class="feld"><label>Benutzername</label><input type="text" value={name} autoCapitalize="none" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
      <button type="button" class="knopf gefahr gross" style="width:100%;justify-content:center;margin-top:16px" onClick={async () => {
        if (!name.trim()) return;
        if (gleich(name, ICH())) return melde('fehler', 'Den Benutzer, mit dem du gerade angemeldet bist, kannst du nicht entfernen.');
        if (!confirm(`Benutzer „${name.trim()}“ wirklich entfernen?`)) return;
        if (await aktion('Entferne Benutzer …', async () => { await benutzerEntfernen(name, gh.v, emailVon(name)); if (dienst) await emailEntfernen(name, dienst); await listeSetzen(daten, { name: name.trim(), weg: true }); return true; })) { melde('ok', `Benutzer „${name.trim()}“ entfernt.`); fertig(); }
      }}>Entfernen</button>
    </div>
  );
}

/** Eigenen Notfall-Code (Wiederherstellungscode) erzeugen – damit setzt jeder ein vergessenes Passwort selbst zurück. */
function CodeErstellen({ gh, ich, vorhanden, fertig }: { gh: GitHubSpeicher; ich: string; vorhanden: boolean; fertig: () => void }) {
  const { aktion, melde } = useApp();
  const [code, setCode] = useState<string>();
  if (!code) return (
    <div>
      <p style="margin:0 0 10px">Mit diesem Code setzt du ein vergessenes Passwort <b>selbst</b> zurück – auf der Anmeldeseite unter „Passwort vergessen?“. Niemand sonst muss helfen, es wird keine E-Mail verschickt.</p>
      <p class="grau" style="margin:0 0 16px;font-size:14px">{vorhanden ? 'Du hast schon einen Code. Ein neuer Code ersetzt den alten.' : 'Der Code wird nur einmal angezeigt. Schreib ihn auf oder mach einen Screenshot und bewahr ihn sicher auf.'}</p>
      <button type="button" class="knopf gross" style="width:100%;justify-content:center" onClick={async () => {
        const c = codeErzeugen();
        if (await aktion('Speichere Code …', async () => { await codeSpeichern(ich, c, gh.v); return true; })) { localStorage.setItem(codeMerker(ich), 'ja'); setCode(c); }
      }}>{vorhanden ? 'Neuen Code erzeugen' : 'Code erzeugen'}</button>
    </div>
  );
  return (
    <div>
      <p style="margin:0 0 12px">Dein Notfall-Code für <b>{ich}</b>:</p>
      <div class="code-anzeige">{code}</div>
      <button type="button" class="knopf zweit" style="width:100%;justify-content:center;margin-top:12px" onClick={() => navigator.clipboard?.writeText(code).then(() => melde('ok', 'Code kopiert.'), () => undefined)}><Icon n="kopie" groesse={16} /> Kopieren</button>
      <p class="grau" style="margin:12px 0 14px;font-size:13.5px">Jetzt aufschreiben oder Screenshot machen – nach dem Schließen wird er nie wieder angezeigt.</p>
      <button type="button" class="knopf gross" style="width:100%;justify-content:center" onClick={fertig}>Ich habe ihn sicher aufbewahrt</button>
    </div>
  );
}

/** Eigene E-Mail-Adresse hinterlegen oder ändern */
function EmailSetzen({ gh, ich, info, dienst, fertig }: { gh: GitHubSpeicher; ich: string; info?: BenutzerInfo; dienst: DienstInfo; fertig: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [email, setEmail] = useState(info?.email ?? '');
  const [fehler, setFehler] = useState<string>();
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      if (!emailGueltig(email)) return setFehler('Bitte eine gültige E-Mail-Adresse eingeben.');
      let msg: string | undefined;
      const ok = await aktion('Speichere E-Mail …', async () => {
        try {
          await emailHinterlegen(ich, email, gh.v, dienst);
          await listeSetzen(daten, { name: ich, email: email.trim().toLowerCase(), rolle: daten.nurLesen ? 'betrachter' : 'admin' });
          return true;
        } catch (x) { msg = (x as Error).message; throw x; }
      });
      if (ok) { localStorage.setItem(mailMerker(ich), 'ja'); melde('ok', 'E-Mail gespeichert – „Passwort vergessen?“ schickt jetzt einen Link an diese Adresse.'); fertig(); } else setFehler(msg);
    }}>
      <p class="grau" style="margin:0 0 12px">An diese Adresse schickt die App einen Link, wenn du auf der Anmeldeseite „Passwort vergessen?“ tippst.</p>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld"><label>E-Mail-Adresse</label><input type="email" value={email} autoComplete="email" autoCapitalize="none" onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Speichern</button>
    </form>
  );
}

/** Einmalig: Google-Skript für den E-Mail-Versand verbinden */
function DienstEinrichten({ gh, fertig }: { gh: GitHubSpeicher; fertig: () => void }) {
  const { daten, aktion, melde } = useApp();
  const [url, setUrl] = useState('');
  const [fehler, setFehler] = useState<string>();
  return (
    <div>
      <ol class="schritte">
        <li>Am Computer <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a> öffnen (mit eurem Google-Konto) – ein neues Projekt öffnet sich.</li>
        <li>Den vorhandenen Text löschen und das Skript einfügen: <button type="button" class="knopf zweit klein-knopf" onClick={() => navigator.clipboard?.writeText(MAIL_SKRIPT).then(() => melde('ok', 'Skript kopiert.'), () => undefined)}><Icon n="kopie" groesse={14} /> Skript kopieren</button></li>
        <li>Oben rechts <b>Bereitstellen → Neue Bereitstellung</b> → Zahnrad → <b>Web-App</b>. „Ausführen als: <b>Ich</b>“, „Zugriff: <b>Jeder</b>“ → <b>Bereitstellen</b> und den Zugriff erlauben.</li>
        <li>Die angezeigte <b>Web-App-URL</b> kopieren und hier einfügen:</li>
      </ol>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld"><input type="url" value={url} placeholder="https://script.google.com/macros/s/…/exec" onInput={(e) => setUrl((e.target as HTMLInputElement).value)} /></div>
      <button type="button" class="knopf gross" style="width:100%;justify-content:center;margin-top:14px" onClick={async () => {
        setFehler(undefined);
        let msg: string | undefined;
        const ok = await aktion('Verbinde …', async () => {
          try {
            const schluessel = await dienstEinrichten(url, gh.v);
            await daten.einstellungAendern<DienstInfo>(DIENST_DATEI, 'E-Mail-Dienst verbunden', () => ({ url: url.trim(), schluessel }));
            return true;
          } catch (x) { msg = (x as Error).message; throw x; }
        });
        if (ok) { melde('ok', 'Verbunden. Jetzt noch deine E-Mail-Adresse hinterlegen.'); fertig(); } else setFehler(msg);
      }}>Verbinden</button>
      <p class="hilfe" style="margin-top:12px">Die E-Mails kommen von eurer Gmail-Adresse. Das Skript kennt nur E-Mail-Adressen und Zufallsschlüssel – keine Passwörter und keine Finanzdaten.</p>
    </div>
  );
}
