import { schnappschussLoeschen } from '../speicher/start';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon, type IconName } from '../icons';
import { konto, type ServerIch } from '../speicher/server';
import { SCHLUESSEL_LINK } from '../speicher/zugang';
import { Passwort } from './passwort';

type Fenster = '' | 'einladen' | 'pw' | 'weg' | 'schluessel';

/** Einstellungen im Server-Betrieb: Benutzer einladen, Passwort ändern, Benutzer entfernen. */
export function ServerEinstellungen() {
  const { daten } = useApp();
  const ich = { name: localStorage.getItem('finanzen.benutzer') ?? '', email: localStorage.getItem('finanzen.email') ?? '' };
  const admin = !daten.nurLesen;
  const [fenster, setFenster] = useState<Fenster>('');
  const [liste, setListe] = useState<ServerIch[]>([]);
  const laden = () => { if (admin) konto<{ konten: ServerIch[] }>('konten').then((r) => setListe(r.konten)).catch(() => undefined); };
  useEffect(laden, []);
  const zu = () => setFenster('');
  return (
    <div class="einzeln einstellungen-app">
      <div class="profil">
        <span class="avatar">{(ich.name || '?').slice(0, 1).toUpperCase()}</span>
        <span class="mitte"><b>{ich.name}</b><span class="grau klein">{ich.email}</span></span>
        <span class={`rolle-chip ${admin ? 'admin' : ''}`}>{admin ? 'Admin' : 'Betrachter'}</span>
      </div>
      <h2 class="abschnitt">Benutzer</h2>
      <div class={`admin-kacheln ${admin ? 'drei' : 'zwei'}`}>
        {admin && <Kachel icon="plus" titel="Person einladen" text="Code zum Registrieren" onClick={() => setFenster('einladen')} />}
        <Kachel icon="schloss" titel="Passwort ändern" text="Für dich selbst" onClick={() => setFenster('pw')} />
        {admin && <Kachel icon="kreuz" titel="Benutzer entfernen" text={`${liste.length} registriert`} onClick={() => setFenster('weg')} />}
      </div>
      {liste.length > 0 && <div class="benutzer-liste">{liste.map((b) => <span class="benutzer-chip"><b>{b.name}</b> · {b.email}{b.rolle === 'betrachter' ? ' · nur lesen' : ''}</span>)}</div>}
      <div class="admin-fuss">
        <button type="button" class="knopf zweit" onClick={async () => { schnappschussLoeschen(); await konto('abmelden', {}).catch(() => undefined); location.hash = '#/'; location.reload(); }}><Icon n="schloss" groesse={16} /> Abmelden</button>
      </div>
      {admin && <details class="erweitert"><summary>Erweitert</summary>
        <p class="hilfe"><a onClick={() => setFenster('schluessel')}>GitHub-Zugang des Servers</a> – nur nötig, falls er einmal erneuert werden muss.</p>
      </details>}
      {fenster === 'einladen' && <Blatt titel="Person einladen" zu={zu}><Einladen /></Blatt>}
      {fenster === 'pw' && <Blatt titel="Passwort ändern" zu={zu}><PasswortAendern fertig={zu} /></Blatt>}
      {fenster === 'weg' && <Blatt titel="Benutzer entfernen" zu={zu}><Entfernen liste={liste.filter((b) => b.email !== ich.email)} fertig={() => { zu(); laden(); }} /></Blatt>}
      {fenster === 'schluessel' && <Blatt titel="GitHub-Zugang des Servers" zu={zu}><Schluessel fertig={zu} /></Blatt>}
    </div>
  );
}

function Kachel({ icon, titel, text, onClick }: { icon: IconName; titel: string; text: string; onClick: () => void }) {
  return <button type="button" class="admin-kachel" onClick={onClick}><span class="symbol"><Icon n={icon} groesse={22} /></span><b>{titel}</b><span class="text">{text}</span></button>;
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

function Einladen() {
  const { aktion, melde } = useApp();
  const [code, setCode] = useState<string>();
  const [rolle, setRolle] = useState<'admin' | 'betrachter'>('admin');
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
      <p class="grau" style="margin:14px 0 0;font-size:13.5px">Die andere Person öffnet die App → „Registrieren“ → E-Mail, Benutzername, Passwort und diesen Code. Der Code gilt, bis du einen neuen erstellst. Mit einem Code kann man auch ein vergessenes Passwort neu festlegen.</p>
    </div>
  );
  return (
    <div>
      <p style="margin:0 0 14px">Mit einem Einladungscode legt sich eine weitere Person ihr <b>eigenes Login</b> an – mit E-Mail, Benutzername und Passwort.</p>
      <div class="segment chips" style="margin-bottom:14px">
        <a class={rolle === 'admin' ? 'aktiv' : ''} onClick={() => setRolle('admin')}>Voller Zugriff</a>
        <a class={rolle === 'betrachter' ? 'aktiv' : ''} onClick={() => setRolle('betrachter')}>Nur lesen</a>
      </div>
      {rolle === 'betrachter' && <p class="grau" style="margin:-4px 0 14px;font-size:13.5px">Für eine Betriebsprüfung (Nur-Lese-Zugriff, § 147 Abs. 6 AO): sieht alles, kann aber nichts ändern. Nach der Prüfung unter „Benutzer entfernen“ wieder löschen.</p>}
      <button type="button" class="knopf gross" style="width:100%;justify-content:center" onClick={async () => {
        let c = '';
        if (await aktion('Erstelle Code …', async () => { c = (await konto<{ code: string }>('einladen', { rolle })).code; return true; })) setCode(c);
      }}>Code erstellen</button>
    </div>
  );
}

function PasswortAendern({ fertig }: { fertig: () => void }) {
  const { aktion, melde } = useApp();
  const [alt, setAlt] = useState(''); const [neu, setNeu] = useState(''); const [neu2, setNeu2] = useState('');
  const [fehler, setFehler] = useState<string>();
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      if (neu !== neu2) return setFehler('Die beiden neuen Passwörter stimmen nicht überein.');
      let msg: string | undefined;
      const ok = await aktion('Ändere Passwort …', async () => { try { await konto('passwort', { alt, neu }); return true; } catch (x) { msg = (x as Error).message; throw x; } });
      if (ok) { melde('ok', 'Passwort geändert.'); fertig(); } else setFehler(msg);
    }}>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld"><label>Bisheriges Passwort</label><Passwort value={alt} autoComplete="current-password" onInput={(e: Event) => setAlt((e.target as HTMLInputElement).value)} /></div>
      <div class="feld" style="margin-top:12px"><label>Neues Passwort (mind. 10 Zeichen)</label><Passwort value={neu} autoComplete="new-password" onInput={(e: Event) => setNeu((e.target as HTMLInputElement).value)} /></div>
      <div class="feld" style="margin-top:12px"><label>Wiederholen</label><Passwort value={neu2} autoComplete="new-password" onInput={(e: Event) => setNeu2((e.target as HTMLInputElement).value)} /></div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Passwort ändern</button>
    </form>
  );
}

function Entfernen({ liste, fertig }: { liste: ServerIch[]; fertig: () => void }) {
  const { aktion, melde } = useApp();
  if (!liste.length) return <p class="grau" style="margin:0">Außer dir ist niemand registriert.</p>;
  return (
    <div>
      <p class="grau" style="margin:0 0 12px">Die Person kann sich danach nicht mehr anmelden. Alle Daten bleiben erhalten.</p>
      {liste.map((b) => (
        <div class="leiste" style="margin:0 0 10px;align-items:center">
          <span style="flex:1"><b>{b.name}</b><br /><span class="grau klein">{b.email}</span></span>
          <button type="button" class="knopf gefahr" onClick={async () => {
            if (!confirm(`${b.name} wirklich entfernen?`)) return;
            if (await aktion('Entferne …', async () => { await konto('entfernen', { kennung: b.email }); return true; })) { melde('ok', `${b.name} entfernt.`); fertig(); }
          }}>Entfernen</button>
        </div>
      ))}
    </div>
  );
}

function Schluessel({ fertig }: { fertig: () => void }) {
  const { aktion, melde } = useApp();
  const [token, setToken] = useState('');
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      if (await aktion('Prüfe Schlüssel …', async () => { await konto('schluessel', { token }); return true; })) { melde('ok', 'Neuer GitHub-Zugang gespeichert.'); fertig(); }
    }}>
      <p class="grau" style="margin:0 0 12px">Der Server greift mit diesem Schlüssel auf eure Daten zu. Normalerweise musst du hier nie etwas tun – nur falls GitHub den Schlüssel einmal sperrt.</p>
      <a class="knopf zweit" href={SCHLUESSEL_LINK} target="_blank" rel="noopener" style="width:100%;justify-content:center">Neuen Schlüssel bei GitHub erstellen <Icon n="pfeil" groesse={16} /></a>
      <div class="feld" style="margin-top:12px"><label>GitHub-Schlüssel</label><Passwort value={token} autoComplete="off" onInput={(e: Event) => setToken((e.target as HTMLInputElement).value.trim())} /></div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Speichern</button>
    </form>
  );
}

/** Verfahrensdokumentation: jede Fassung als PDF ablegen – wandert automatisch ins gesperrte Archiv */
