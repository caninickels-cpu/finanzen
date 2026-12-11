/**
 * Passwort zurücksetzen per E-Mail – ohne eigenen Server.
 *
 * Ein kleines Google-Apps-Script im Google-Konto des Admins verschickt die E-Mails (kostenlos, über Gmail).
 * - Für jeden Benutzer erzeugt die App ein zufälliges Geheimnis und legt damit eine verschlüsselte Kopie
 *   des Zugangs in zugang.json ab (wie ein Passwort, nur zufällig).
 * - Das Geheimnis und die E-Mail-Adresse kennt nur das Skript (Script Properties im Google-Konto).
 * - „Passwort vergessen?“: Die App schickt nur die E-Mail-Adresse ans Skript. Ist sie bekannt, verschickt das
 *   Skript einen Link mit dem Geheimnis. Über den Link setzt man ein neues Passwort; danach wird das
 *   Geheimnis sofort erneuert (der Link funktioniert also nur einmal).
 */
import type { Verbindung } from './github';
import { geheimnisEintragen, mailDienstLesen, mailDienstSetzen, mitGeheimnisNeuesPasswort } from './zugang';

const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const neuesGeheimnis = () => b64url(crypto.getRandomValues(new Uint8Array(24)));
export const emailGueltig = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/** App-Adresse für Links (immer die offizielle Adresse, nie eine aus der Anfrage) */
export function appAdresse(): string {
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
}

async function rufen(url: string, daten: object): Promise<any> {
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(daten) });
  } catch { throw new Error('Der E-Mail-Dienst ist nicht erreichbar – bitte Internetverbindung prüfen.'); }
  try { return await r.json(); } catch { throw new Error('Der E-Mail-Dienst hat nicht wie erwartet geantwortet – ist die Web-App mit Zugriff „Jeder“ bereitgestellt und endet die Adresse auf /exec?'); }
}

/** Einrichten: URL prüfen, Schlüssel festlegen (beim allerersten Aufruf) und in zugang.json die URL hinterlegen. */
export async function dienstEinrichten(url: string, v: Verbindung, schluesselAlt?: string): Promise<string> {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url.trim())) throw new Error('Bitte die Web-App-URL einfügen – sie beginnt mit https://script.google.com/macros/s/ und endet auf /exec.');
  const schluessel = schluesselAlt ?? neuesGeheimnis();
  const j = await rufen(url.trim(), { aktion: 'einrichten', schluessel, app: appAdresse() });
  if (!j.ok) throw new Error(j.fehler ?? 'Einrichten hat nicht geklappt.');
  await mailDienstSetzen(url.trim(), v);
  return schluessel;
}

/** E-Mail für einen Benutzer hinterlegen (oder ändern). Erneuert dabei das Geheimnis. */
export async function emailHinterlegen(name: string, email: string, v: Verbindung, dienst: { url: string; schluessel: string }): Promise<void> {
  if (!emailGueltig(email)) throw new Error('Bitte eine gültige E-Mail-Adresse eingeben.');
  const geheimnis = neuesGeheimnis();
  await geheimnisEintragen(name, geheimnis, v);
  const j = await rufen(dienst.url, { aktion: 'registrieren', schluessel: dienst.schluessel, name: name.trim(), email: email.trim().toLowerCase(), geheimnis, app: appAdresse() });
  if (!j.ok) throw new Error(j.fehler ?? 'Die E-Mail-Adresse konnte nicht hinterlegt werden.');
}

export async function emailEntfernen(name: string, dienst: { url: string; schluessel: string }): Promise<void> {
  await rufen(dienst.url, { aktion: 'entfernen', schluessel: dienst.schluessel, name: name.trim() }).catch(() => undefined);
}

/** „Passwort vergessen?“ – verschickt (falls die Adresse bekannt ist) eine E-Mail mit Link. */
export async function resetAnfordern(email: string): Promise<void> {
  if (!emailGueltig(email)) throw new Error('Bitte eine gültige E-Mail-Adresse eingeben.');
  const url = await mailDienstLesen();
  if (!url) throw new Error('Das Zurücksetzen per E-Mail ist noch nicht eingerichtet. Bitte einen Admin fragen oder den Notfall-Code nutzen.');
  const j = await rufen(url, { aktion: 'senden', email: email.trim().toLowerCase() });
  if (!j.ok) throw new Error(j.fehler ?? 'Die E-Mail konnte nicht verschickt werden.');
}

/** Link aus der E-Mail einlösen: neues Passwort setzen. Gibt die Verbindung zurück (= angemeldet). */
export async function resetEinloesen(name: string, geheimnis: string, neuesPasswort: string): Promise<Verbindung> {
  return mitGeheimnisNeuesPasswort(name, geheimnis, neuesPasswort);
}

/** Text des Google-Skripts – zum Kopieren in script.google.com */
export const MAIL_SKRIPT = `// C&D Finanzen – Passwort zurücksetzen per E-Mail
// Einmal unter script.google.com als neues Projekt einfügen, dann:
// Bereitstellen → Neue Bereitstellung → Web-App → Ausführen als: Ich → Zugriff: Jeder → Bereitstellen.
// Die angezeigte Web-App-URL in der App unter Einstellungen → „Passwort per E-Mail“ einfügen.

function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  var P = PropertiesService.getScriptProperties();
  var key = P.getProperty('SCHLUESSEL');
  function ok(x) { return ContentService.createTextOutput(JSON.stringify(x || { ok: true })).setMimeType(ContentService.MimeType.JSON); }
  function nein(t) { return ok({ ok: false, fehler: t }); }

  if (d.aktion === 'einrichten') {
    if (key && key !== d.schluessel) return nein('Dieses Skript ist schon mit einer anderen App verbunden.');
    P.setProperty('SCHLUESSEL', d.schluessel);
    if (/^https:\\/\\/[a-z0-9-]+\\.github\\.io\\//.test(d.app || '')) P.setProperty('APP', d.app);
    return ok();
  }
  if (d.aktion === 'registrieren' || d.aktion === 'entfernen') {
    if (!key || d.schluessel !== key) return nein('Schlüssel stimmt nicht.');
    var alle = P.getProperties();
    for (var k in alle) if (k.indexOf('u:') === 0) {
      try { if (JSON.parse(alle[k]).name.toLowerCase() === String(d.name).toLowerCase()) P.deleteProperty(k); } catch (x) {}
    }
    if (d.aktion === 'registrieren') P.setProperty('u:' + String(d.email).toLowerCase(), JSON.stringify({ name: d.name, geheimnis: d.geheimnis }));
    return ok();
  }
  if (d.aktion === 'senden') {
    var email = String(d.email || '').trim().toLowerCase();
    var u = P.getProperty('u:' + email);
    var zuletzt = Number(P.getProperty('t:' + email) || 0);
    if (u && Date.now() - zuletzt > 5 * 60 * 1000) {
      P.setProperty('t:' + email, String(Date.now()));
      var x = JSON.parse(u);
      var app = P.getProperty('APP') || 'https://caninickels-cpu.github.io/finanzen/';
      var link = app + '#/passwort-neu?n=' + encodeURIComponent(x.name) + '&g=' + encodeURIComponent(x.geheimnis);
      MailApp.sendEmail({
        to: email,
        name: 'C&D Finanzen',
        subject: 'C&D Finanzen – Passwort zurücksetzen',
        htmlBody: '<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;color:#3b2a22">'
          + '<p>Hallo ' + x.name + ',</p><p>du hast ein neues Passwort für C&amp;D Finanzen angefordert.</p>'
          + '<p><a href="' + link + '" style="display:inline-block;background:#c4705e;color:#fff;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:600">Neues Passwort festlegen</a></p>'
          + '<p style="color:#8a7a70;font-size:13px">Der Link funktioniert nur einmal. Wenn du das nicht warst, ignorier diese E-Mail einfach – dein Passwort bleibt unverändert.</p></div>'
      });
    }
    return ok(); // immer gleiche Antwort – verrät nicht, ob die Adresse bekannt ist
  }
  return nein('Unbekannte Aktion.');
}
`;

// ------------------------------------------------ Benutzerliste & Dienst (privates Daten-Repository) ----
export interface BenutzerInfo { name: string; email?: string; rolle: 'admin' | 'betrachter' }
export interface DienstInfo { url: string; schluessel: string }
export const BENUTZER_DATEI = 'einstellungen/benutzer.json';
export const DIENST_DATEI = 'einstellungen/mail-dienst.json';

/** Nach dem Zurücksetzen: Geheimnis sofort erneuern, damit der Link aus der E-Mail nur einmal funktioniert. */
export async function nachReset(name: string, v: Verbindung): Promise<void> {
  const { GitHubSpeicher } = await import('./github');
  const gh = new GitHubSpeicher(v);
  const { dateien } = await gh.alleDateien();
  const lies = async <T>(p: string): Promise<T | undefined> => { const sha = dateien.get(p); return sha ? JSON.parse(await gh.blobText(sha)) : undefined; };
  const dienst = await lies<DienstInfo>(DIENST_DATEI);
  const email = (await lies<BenutzerInfo[]>(BENUTZER_DATEI))?.find((b) => b.name.trim().toLowerCase() === name.trim().toLowerCase())?.email;
  if (dienst && email) await emailHinterlegen(name, email, v, dienst);
}
