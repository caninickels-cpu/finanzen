import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon, type IconName } from '../icons';
import { aufVercel, konto, NETLIFY_ADRESSE, serverStatus, type ServerIch } from '../speicher/server';
import { SCHLUESSEL_LINK } from '../speicher/zugang';
import { Passwort } from './passwort';
import { Feld } from '../ui';

type Fenster = '' | 'einladen' | 'pw' | 'weg' | 'schluessel' | 'archiv';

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
      {admin && aufVercel() && <UmzugNetlifyKarte />}
      <h2 class="abschnitt">Benutzer</h2>
      <div class={`admin-kacheln ${admin ? 'drei' : 'zwei'}`}>
        {admin && <Kachel icon="plus" titel="Person einladen" text="Code zum Registrieren" onClick={() => setFenster('einladen')} />}
        <Kachel icon="schloss" titel="Passwort ändern" text="Für dich selbst" onClick={() => setFenster('pw')} />
        {admin && <Kachel icon="kreuz" titel="Benutzer entfernen" text={`${liste.length} registriert`} onClick={() => setFenster('weg')} />}
      </div>
      <h2 class="abschnitt">Aufbewahrung (GoBD)</h2>
      <ArchivKarte admin={admin} oeffnen={() => setFenster('archiv')} />
      <VerfahrensdokuKarte admin={admin} />
      {liste.length > 0 && <div class="benutzer-liste">{liste.map((b) => <span class="benutzer-chip"><b>{b.name}</b> · {b.email}{b.rolle === 'betrachter' ? ' · nur lesen' : ''}</span>)}</div>}
      {admin && <p class="hilfe" style="text-align:center;margin-top:14px"><a onClick={() => setFenster('schluessel')}>GitHub-Zugang des Servers</a> – nur nötig, falls er einmal erneuert werden muss</p>}
      <div class="admin-fuss">
        <button type="button" class="knopf zweit" onClick={async () => { await konto('abmelden', {}).catch(() => undefined); location.hash = '#/'; location.reload(); }}><Icon n="schloss" groesse={16} /> Abmelden</button>
        <a class="knopf text" href="#/">Zur Startseite</a>
      </div>
      {fenster === 'einladen' && <Blatt titel="Person einladen" zu={zu}><Einladen /></Blatt>}
      {fenster === 'pw' && <Blatt titel="Passwort ändern" zu={zu}><PasswortAendern fertig={zu} /></Blatt>}
      {fenster === 'weg' && <Blatt titel="Benutzer entfernen" zu={zu}><Entfernen liste={liste.filter((b) => b.email !== ich.email)} fertig={() => { zu(); laden(); }} /></Blatt>}
      {fenster === 'archiv' && <Blatt titel="Unveränderbares Archiv" zu={zu}><ArchivEinrichten fertig={zu} /></Blatt>}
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
        <a class={rolle === 'betrachter' ? 'aktiv' : ''} onClick={() => setRolle('betrachter')}>Nur lesen (Steuerberater, Prüfer)</a>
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
function VerfahrensdokuKarte({ admin }: { admin: boolean }) {
  const { daten, aktion, melde } = useApp();
  const [, neu] = useState(0);
  const fassungen = daten.verfahrensdokus;
  const letzte = fassungen[0]?.split('/').pop()?.slice(0, 10);
  return (
    <div class={`karte archiv-karte ${letzte ? 'ok' : 'warn'}`} style="margin-top:10px">
      <b>Verfahrensdokumentation</b>
      <span>{letzte ? `Fassung vom ${letzte.split('-').reverse().join('.')} abgelegt${fassungen.length > 1 ? ` · ${fassungen.length} Fassungen insgesamt` : ''} – unveränderbar archiviert.` : 'Noch keine Fassung abgelegt. Legt das PDF hier ab, dann liegt es zusammen mit den Unterlagen im gesperrten Archiv.'}</span>
      <span class="grau klein">Wenn sich an euren Abläufen etwas ändert: Dokument anpassen, als PDF herunterladen und hier als neue Fassung ablegen. Alte Fassungen bleiben erhalten.</span>
      <span style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        {fassungen[0] && <button type="button" class="knopf zweit" onClick={() => aktion('Lade …', async () => { const b = await daten.dateiBytes(fassungen[0]); const u = URL.createObjectURL(new Blob([b as BlobPart], { type: 'application/pdf' })); window.open(u, '_blank'); })}>Ansehen</button>}
        {admin && <label class="knopf zweit" style="cursor:pointer">Neue Fassung ablegen (PDF)
          <input type="file" accept="application/pdf,.pdf" style="display:none" onChange={async (e) => {
            const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = '';
            if (!f) return;
            if (await aktion('Lege Verfahrensdokumentation ab …', async () => { await daten.verfahrensdokuAblegen({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); return true; })) { melde('ok', 'Neue Fassung abgelegt – sie wird gleich ins Archiv übernommen.'); neu((x) => x + 1); }
          }} />
        </label>}
      </span>
    </div>
  );
}

/** Einmaliger Umzug von Vercel (nur private Nutzung erlaubt) zu Netlify (geschäftliche Nutzung auch kostenlos erlaubt) */
function UmzugNetlifyKarte() {
  const { aktion, melde } = useApp();
  const [ziel, setZiel] = useState(localStorage.getItem('finanzen.umzugziel') || NETLIFY_ADRESSE);
  const [fertig, setFertig] = useState('');
  const umziehen = () => aktion('Ziehe um …', async () => {
    const z = ziel.trim().replace(/\/+$/, '');
    if (!/^https:\/\/[a-z0-9-]+\.netlify\.app$/.test(z) && !localStorage.getItem("finanzen.umzugtest")) throw new Error('Bitte die Netlify-Adresse so eintragen: https://name.netlify.app');
    const st = await serverStatus(z);
    if (!st) throw new Error(`Unter ${z} läuft die App noch nicht. Bitte erst die Schritte in Netlify abschließen.`);
    if (st.eingerichtet) throw new Error(`Unter ${z} ist schon alles eingerichtet – der Umzug ist erledigt.`);
    const paket = await konto('umzugExport', {});
    const r = await konto<{ konten: number; archiv: boolean }>('umzugImport', paket, z);
    await konto('umzugFertig', { ziel: z });
    setFertig(z);
    melde('ok', `Umzug erledigt: ${r.konten} Benutzer${r.archiv ? ' und das Archiv' : ''} übertragen.`);
  });
  if (fertig) return (
    <div class="karte umzug-karte" style="margin-bottom:16px">
      <b>Umzug erledigt</b>
      <span>Ab sofort läuft die App unter <b>{fertig.replace('https://', '')}</b>. Meldet euch dort mit eurem bisherigen Passwort an. Diese Adresse leitet ab jetzt automatisch weiter.</span>
      <span style="margin-top:12px"><a class="knopf" href={fertig}>Zur neuen Adresse</a></span>
    </div>
  );
  return (
    <div class="karte umzug-karte" style="margin-bottom:16px">
      <b>Umzug auf die neue Adresse</b>
      <span>Überträgt alle Benutzer mit ihren Passwörtern, den GitHub-Zugang und die Archiv-Einstellung auf die neue Adresse. Eure Daten bleiben, wo sie sind.</span>
      <Feld label="Neue Adresse" wert={ziel} setze={setZiel} />
      <span style="margin-top:10px"><button type="button" class="knopf" onClick={umziehen}>Jetzt umziehen</button></span>
    </div>
  );
}

interface ArchivStatus { eingerichtet: boolean; bucket: string | null; gesamt: number; zuletzt: string | null; sperreBis: string | null; fehler: { am: string; text: string } | null }
const datum = (iso: string) => new Date(iso).toLocaleDateString('de-DE');

/** Statuskarte: wie viele Unterlagen unveränderbar archiviert sind */
function ArchivKarte({ admin, oeffnen }: { admin: boolean; oeffnen: () => void }) {
  const { aktion, melde } = useApp();
  const [st, setSt] = useState<ArchivStatus>();
  const laden = () => fetch('./api/archiv?aktion=status', { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.ok ? r.json() : undefined).then(setSt).catch(() => undefined);
  useEffect(() => { laden(); }, []);
  if (!st) return <div class="karte archiv-karte"><span class="grau">Lade …</span></div>;
  if (!st.eingerichtet) return (
    <div class="karte archiv-karte warn">
      <b>Noch nicht eingerichtet</b>
      <span>Rechnungen und Belege müssen 8 Jahre (Bücher 10 Jahre) so aufbewahrt werden, dass niemand sie ändern oder löschen kann. Das Archiv kostet nichts und ist in etwa 10 Minuten eingerichtet.</span>
      {admin && <button type="button" class="knopf gross" style="margin-top:12px;width:100%;justify-content:center" onClick={oeffnen}>Archiv einrichten</button>}
    </div>
  );
  return (
    <div class={`karte archiv-karte ${st.fehler ? 'warn' : 'ok'}`}>
      <b>{st.gesamt} Unterlagen unveränderbar gesichert</b>
      <span>Sperre bis {st.sperreBis ? datum(st.sperreBis) : '–'} · Backblaze-Bucket „{st.bucket}“ · zuletzt abgeglichen {st.zuletzt ? new Date(st.zuletzt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '–'}</span>
      {st.fehler && <span class="fehlerzeile">Letzter Fehler ({datum(st.fehler.am)}): {st.fehler.text}</span>}
      <button type="button" class="knopf zweit" style="margin-top:12px" onClick={async () => {
        let r: any;
        if (await aktion('Gleiche ab …', async () => { const x = await fetch('./api/archiv?aktion=abgleich', { method: 'POST', credentials: 'same-origin' }); r = await x.json(); if (!x.ok) throw new Error(r.fehler); return true; })) {
          melde('ok', r.neu ? `${r.neu} neue Unterlagen gesichert.` : 'Alles ist bereits gesichert.'); laden();
        }
      }}>Jetzt abgleichen</button>
    </div>
  );
}

/** Einrichtung: Backblaze-Konto, Bucket mit Object Lock, Schlüssel */
function ArchivEinrichten({ fertig }: { fertig: () => void }) {
  const { aktion, melde } = useApp();
  const [keyId, setKeyId] = useState(''); const [appKey, setAppKey] = useState(''); const [bucket, setBucket] = useState('cd-finanzen-archiv');
  const [fehler, setFehler] = useState<string>();
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setFehler(undefined);
      let r: any; let msg: string | undefined;
      const ok = await aktion('Richte Archiv ein …', async () => {
        const x = await fetch('./api/archiv?aktion=einrichten', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyId, appKey, bucket }) });
        r = await x.json(); if (!x.ok) { msg = r.fehler; throw new Error(r.fehler); } return true;
      });
      if (ok) { melde('ok', `Archiv eingerichtet – ${r.gesamt ?? 0} Unterlagen gesichert.`); fertig(); location.reload(); } else setFehler(msg);
    }}>
      <p class="grau" style="margin:0 0 12px">Die Unterlagen landen zusätzlich bei <b>Backblaze</b> (kostenlos bis 10 GB – das reicht für Jahrzehnte) in einem gesperrten Speicher. Dort kann sie <b>10 Jahre lang niemand ändern oder löschen</b> – auch ihr selbst nicht. Jede neue Rechnung wird automatisch dazugelegt.</p>
      <ol class="schritte">
        <li><a href="https://www.backblaze.com/sign-up/cloud-storage" target="_blank" rel="noopener"><b>Kostenloses Backblaze-Konto anlegen</b></a> (nur E-Mail und Passwort, keine Kreditkarte). Region: <b>EU Central</b>.</li>
        <li>„Buckets“ → <b>Create a Bucket</b>: Name z. B. <b>cd-finanzen-archiv</b>, Files: <b>Private</b>, <b>Object Lock: Enable</b>. Erstellen.</li>
        <li>„Application Keys“ → <b>Add a New Application Key</b>: Name „C&amp;D Finanzen“, Zugriff nur auf <b>diesen Bucket</b>, Typ <b>Read and Write</b>. Erstellen.</li>
        <li><b>keyID</b> und <b>applicationKey</b> hier einfügen (der applicationKey wird nur einmal angezeigt).</li>
      </ol>
      {fehler && <div class="meldung fehler">{fehler}</div>}
      <div class="feld" style="margin-top:8px"><label>Bucket-Name</label><input type="text" value={bucket} onInput={(e) => setBucket((e.target as HTMLInputElement).value)} autoCapitalize="none" spellcheck={false} required /></div>
      <div class="feld" style="margin-top:10px"><label>keyID</label><input type="text" value={keyId} onInput={(e) => setKeyId((e.target as HTMLInputElement).value.trim())} autoCapitalize="none" spellcheck={false} required /></div>
      <div class="feld" style="margin-top:10px"><label>applicationKey</label><Passwort value={appKey} onInput={(e: Event) => setAppKey((e.target as HTMLInputElement).value.trim())} autoComplete="off" required /></div>
      <button class="knopf gross" style="width:100%;justify-content:center;margin-top:16px">Prüfen &amp; einrichten</button>
      <p class="hilfe" style="margin:10px 0 0">Die App prüft beim Einrichten mit einer Testdatei, dass die Sperre wirklich greift. Der Schlüssel wird nur verschlüsselt auf dem Server gespeichert.</p>
    </form>
  );
}
