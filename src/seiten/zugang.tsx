import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { GitHubSpeicher } from '../speicher/github';
import { sitzungVergessen } from '../speicher/sitzung';
import { anmelden, appRepo, benutzerAnzahl, benutzerEntfernen, benutzerSpeichern, benutzerVorhanden, codeErzeugen, codeSpeichern, hatCode, MIN_LAENGE } from '../speicher/zugang';
import { Icon, type IconName } from '../icons';
import { BENUTZER_DATEI, DIENST_DATEI, dienstEinrichten, emailEntfernen, emailGueltig, emailHinterlegen, MAIL_SKRIPT, type BenutzerInfo, type DienstInfo } from '../speicher/mailreset';
import type { Daten } from '../speicher/daten';

const ICH = () => localStorage.getItem('finanzen.benutzer') ?? '';
const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
type Fenster = '' | 'neu' | 'pw' | 'weg' | 'code' | 'mail' | 'dienst';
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
  const { daten, gehe, aktion } = useApp();
  const gh = daten.gh instanceof GitHubSpeicher ? daten.gh : undefined;
  const admin = !daten.nurLesen;
  const ich = ICH() || (daten.benutzer === 'demo' ? 'Demo' : '–');
  const [anzahl, setAnzahl] = useState<number>();
  const [fenster, setFenster] = useState<Fenster>(new URLSearchParams(location.hash.split('?')[1] ?? '').has('code') ? 'code' : '');
  const [code, setCode] = useState<boolean>();
  const [eingetragen, setEingetragen] = useState<boolean>();
  const [liste, setListe] = useState<BenutzerInfo[]>([]);
  const [dienst, setDienst] = useState<DienstInfo | null>();
  const listeLaden = () => { daten.einstellungLesen<BenutzerInfo[]>(BENUTZER_DATEI).then((l) => setListe(l ?? [])).catch(() => undefined); daten.einstellungLesen<DienstInfo>(DIENST_DATEI).then((d) => setDienst(d ?? null)).catch(() => setDienst(null)); };
  const meine = liste.find((b) => gleich(b.name, ich));
  const neuLaden = () => benutzerAnzahl().then(setAnzahl).catch(() => undefined);
  useEffect(() => { listeLaden(); if (gh) { neuLaden(); benutzerVorhanden(ich).then(setEingetragen).catch(() => undefined); hatCode(ich).then((x) => { setCode(x); if (x) localStorage.setItem(codeMerker(ich), 'ja'); }).catch(() => undefined); } }, []);
  const zu = () => setFenster('');

  return (
    <div class="einzeln einstellungen-app">
      <div class="profil">
        <span class="avatar">{ich.slice(0, 1).toUpperCase()}</span>
        <span class="mitte"><b>{ich}</b><span class="grau klein">{meine?.email ?? 'Keine E-Mail hinterlegt'}</span></span>
        <span class={`rolle-chip ${admin ? 'admin' : ''}`}>{admin ? 'Admin' : 'Betrachter'}</span>
      </div>

      {gh && eingetragen === false && <GeraeteEinrichten gh={gh} ich={ich} fertig={() => { setEingetragen(true); neuLaden(); }} />}
      {gh && admin && eingetragen && dienst === null && (
        <button type="button" class="karte einrichten-karte einrichten-knopf" onClick={() => setFenster('dienst')}>
          <span class="pin-symbol"><Icon n="mail" groesse={18} /></span>
          <span class="mitte"><b>„Passwort vergessen“ per E-Mail einrichten</b><span class="grau">Einmalig, ca. 5 Minuten – danach kann jeder sein Passwort selbst per E-Mail zurücksetzen.</span></span>
          <Icon n="pfeil" groesse={16} />
        </button>
      )}

      <h2 class="abschnitt">Benutzer</h2>
      <div class={`admin-kacheln ${admin ? 'vier' : 'zwei'}`}>
        {admin && <Kachel icon="plus" titel="Benutzer anlegen" text="Admin oder Betrachter" aus={!gh} onClick={() => setFenster('neu')} />}
        <Kachel icon="schloss" titel="Passwort ändern" text="Für dich selbst" aus={!gh} onClick={() => setFenster('pw')} />
        <Kachel icon="mail" titel="Meine E-Mail" text={meine?.email ? meine.email : dienst === null ? 'Erst E-Mail-Versand einrichten' : 'Fehlt – fürs Passwort-Zurücksetzen'} warn={!meine?.email && !!dienst} aus={!gh || eingetragen === false || !dienst} onClick={() => setFenster('mail')} />
        {admin && <Kachel icon="kreuz" titel="Benutzer entfernen" text={anzahl ? `${anzahl} Benutzer eingerichtet` : 'Zugang löschen'} aus={!gh} onClick={() => setFenster('weg')} />}
      </div>
      {liste.length > 0 && <div class="benutzer-liste">{liste.map((b) => <span class="benutzer-chip"><b>{b.name}</b> · {b.rolle === 'admin' ? 'Admin' : 'Betrachter'}{b.email ? ` · ${b.email}` : ''}</span>)}</div>}
      {gh && <p class="hilfe" style="text-align:center;margin-top:14px"><a onClick={() => setFenster('code')}>Notfall-Code{code ? ' (eingerichtet)' : ''}</a> – falls die E-Mail mal nicht ankommt</p>}
      {!gh && <p class="hilfe" style="text-align:center">Im Demo-Modus lassen sich keine Benutzer verwalten.</p>}


      <div class="admin-fuss">
        <button type="button" class="knopf zweit" onClick={async () => { await sitzungVergessen(); location.reload(); }}><Icon n="schloss" groesse={16} /> Abmelden</button>
        <a class="knopf text" href="#/">Zur Startseite</a>
      </div>

      {gh && fenster === 'neu' && <Blatt titel="Benutzer anlegen" zu={zu}><NeuerBenutzer gh={gh} dienst={dienst ?? undefined} fertig={() => { zu(); neuLaden(); listeLaden(); }} /></Blatt>}
      {gh && fenster === 'mail' && dienst && <Blatt titel="Meine E-Mail" zu={zu}><EmailSetzen gh={gh} ich={ich} info={meine} dienst={dienst} fertig={() => { zu(); listeLaden(); }} /></Blatt>}
      {gh && fenster === 'dienst' && <Blatt titel="E-Mail-Versand einrichten" zu={zu}><DienstEinrichten gh={gh} fertig={() => { zu(); listeLaden(); setFenster('mail'); }} /></Blatt>}
      {gh && fenster === 'pw' && <Blatt titel={`Passwort ändern – ${ich}`} zu={zu}><PasswortAendern gh={gh} fertig={zu} /></Blatt>}
      {gh && fenster === 'code' && <Blatt titel="Notfall-Code" zu={zu}><CodeErstellen gh={gh} ich={ich} vorhanden={!!code} fertig={() => { setCode(true); zu(); }} /></Blatt>}
      {gh && fenster === 'weg' && <Blatt titel="Benutzer entfernen" zu={zu}><BenutzerEntfernen gh={gh} liste={liste} dienst={dienst ?? undefined} fertig={() => { zu(); neuLaden(); listeLaden(); }} /></Blatt>}
    </div>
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
        <div class="feld s3"><label>Passwort (mind. {MIN_LAENGE} Zeichen)</label><input type="password" value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s3"><label>Wiederholen</label><input type="password" value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} /></div>
      </div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Benutzer anlegen</button>
    </form>
  );
}

function PasswortAendern({ gh, fertig }: { gh: GitHubSpeicher; fertig: () => void }) {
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
        try { await anmelden(ich, alt); await benutzerSpeichern(ich, pw1, gh.v); return true; }
        catch (x) { msg = (x as Error).message.includes('falsch') ? 'Das bisherige Passwort ist falsch.' : (x as Error).message; throw x; }
      });
      if (ok) { melde('ok', 'Passwort geändert – gilt ab sofort auf allen Geräten.'); fertig(); } else setFehler(msg);
    }}>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld"><label>Bisheriges Passwort</label><input type="password" value={alt} autoComplete="current-password" onInput={(e) => setAlt((e.target as HTMLInputElement).value)} /></div>
      <div class="raster" style="margin-top:12px">
        <div class="feld s3"><label>Neues Passwort</label><input type="password" value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s3"><label>Wiederholen</label><input type="password" value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} /></div>
      </div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Passwort ändern</button>
    </form>
  );
}

function BenutzerEntfernen({ gh, liste, dienst, fertig }: { gh: GitHubSpeicher; liste: BenutzerInfo[]; dienst?: DienstInfo; fertig: () => void }) {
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
        if (await aktion('Entferne Benutzer …', async () => { await benutzerEntfernen(name, gh.v); if (dienst) await emailEntfernen(name, dienst); await listeSetzen(daten, { name: name.trim(), weg: true }); return true; })) { melde('ok', `Benutzer „${name.trim()}“ entfernt.`); fertig(); }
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

/** Die Anmeldung gilt bisher nur auf diesem Gerät (kein Eintrag in zugang.json) – jetzt für alle Geräte einrichten. */
function GeraeteEinrichten({ gh, ich, fertig }: { gh: GitHubSpeicher; ich: string; fertig: () => void }) {
  const { aktion, melde } = useApp();
  const [name, setName] = useState(ich && ich !== '–' ? ich : '');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState<string>();
  return (
    <form class="karte einrichten-karte" onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      if (!name.trim()) return setFehler('Bitte einen Benutzernamen eingeben.');
      if (pw1.length < MIN_LAENGE) return setFehler(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
      if (pw1 !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein.');
      let msg: string | undefined;
      const ok = await aktion('Richte Anmeldung ein …', async () => {
        try { await benutzerSpeichern(name, pw1, gh.v); return true; } catch (x) { msg = (x as Error).message; throw x; }
      });
      if (ok) { localStorage.setItem('finanzen.benutzer', name.trim()); melde('ok', 'Eingerichtet – jetzt klappt die Anmeldung auf jedem Gerät.'); fertig(); } else { setFehler(msg); setTimeout(() => document.querySelector('.rechte-hilfe')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }
    }}>
      <div class="leiste" style="margin:0 0 6px;align-items:center"><span class="pin-symbol"><Icon n="hinweis" groesse={18} /></span><h2 style="margin:0">Anmeldung für alle Geräte einrichten</h2></div>
      <p class="grau" style="margin:0 0 12px">Deine Anmeldung ist bisher nur auf diesem Gerät gespeichert. Leg einmal Benutzername und Passwort fest – dann klappt die Anmeldung überall, und Notfall-Code und weitere Benutzer funktionieren.</p>
      {fehler && (fehler.includes('darf noch nicht') ? <RechteHilfe repo={appRepoName()} /> : <div class="meldung fehler">{fehler}</div>)}
      <div class="raster">
        <div class="feld s6"><label>Benutzername</label><input type="text" value={name} autoCapitalize="none" autoComplete="username" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s3"><label>Passwort (mind. {MIN_LAENGE} Zeichen)</label><input type="password" value={pw1} autoComplete="new-password" onInput={(e) => setPw1((e.target as HTMLInputElement).value)} /></div>
        <div class="feld s3"><label>Wiederholen</label><input type="password" value={pw2} autoComplete="new-password" onInput={(e) => setPw2((e.target as HTMLInputElement).value)} /></div>
      </div>
      <button class="knopf" style="margin-top:14px">{fehler?.includes('darf noch nicht') ? 'Nochmal versuchen' : 'Einrichten'}</button>
    </form>
  );
}

function appRepoName() {
  try { return appRepo().repo; } catch { return 'finanzen'; }
}

/** Schritt-für-Schritt-Hilfe, wenn der GitHub-Schlüssel noch nicht ins App-Repository schreiben darf */
function RechteHilfe({ repo }: { repo: string }) {
  return (
    <div class="rechte-hilfe">
      <b>Noch ein Schritt bei GitHub nötig</b>
      <p>Dein GitHub-Schlüssel darf bisher nur eure Daten speichern. Für die gemeinsame Anmeldung muss er zusätzlich ins Repository „{repo}“ schreiben dürfen. So geht’s (ca. 1 Minute):</p>
      <ol class="schritte">
        <li>Unten auf <b>„GitHub öffnen“</b> tippen und bei GitHub anmelden, falls nötig.</li>
        <li>Euren Schlüssel in der Liste antippen (z. B. „Rechnungen“) und oben rechts auf <b>Edit</b> tippen.</li>
        <li>Runterscrollen zu <b>Repository access</b> → <b>Select repositories</b> → zusätzlich <b>{repo}</b> anhaken. „rechnungen-daten“ bleibt angehakt.</li>
        <li>Darunter bei <b>Permissions → Contents</b> muss <b>Read and write</b> stehen.</li>
        <li>Ganz unten auf <b>Update</b> tippen. Der Schlüssel bleibt derselbe – nichts neu eintippen.</li>
        <li>Zurück in die App und auf <b>„Nochmal versuchen“</b> tippen.</li>
      </ol>
      <a class="knopf zweit" href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">GitHub öffnen <Icon n="pfeil" groesse={16} /></a>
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
