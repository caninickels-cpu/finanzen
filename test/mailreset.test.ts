// Ablauf „Passwort vergessen per E-Mail“ mit nachgebautem GitHub (zugang.json) und nachgebautem Google-Skript
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) (globalThis as any).crypto = webcrypto;
(globalThis as any).location = { hostname: 'caninickels-cpu.github.io', pathname: '/finanzen/', origin: 'https://caninickels-cpu.github.io' };
const { benutzerSpeichern, anmelden } = await import('../src/speicher/zugang');
const { dienstEinrichten, emailHinterlegen, resetAnfordern, resetEinloesen } = await import('../src/speicher/mailreset');
let f = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) f++; };
const v = { token: 'github_pat_TEST', owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' };
let datei: string | null = null;
const P: Record<string, string> = {}; const mails: { to: string; link: string }[] = [];
const URL = 'https://script.google.com/macros/s/ABC123/exec';
(globalThis as any).fetch = async (url: string, o?: RequestInit) => {
  if (url.startsWith('https://script.google.com')) {
    const d = JSON.parse(String(o!.body)); const ok = (x: object = { ok: true }) => new Response(JSON.stringify(x));
    if (d.aktion === 'einrichten') { if (P.SCHLUESSEL && P.SCHLUESSEL !== d.schluessel) return ok({ ok: false, fehler: 'schon verbunden' }); P.SCHLUESSEL = d.schluessel; P.APP = d.app; return ok(); }
    if (d.aktion === 'registrieren') { if (d.schluessel !== P.SCHLUESSEL) return ok({ ok: false, fehler: 'Schlüssel' }); for (const k of Object.keys(P)) if (k.startsWith('u:') && JSON.parse(P[k]).name.toLowerCase() === d.name.toLowerCase()) delete P[k]; P['u:' + d.email] = JSON.stringify({ name: d.name, geheimnis: d.geheimnis }); return ok(); }
    if (d.aktion === 'senden') { const u = P['u:' + d.email]; if (u) { const x = JSON.parse(u); mails.push({ to: d.email, link: `${P.APP}#/passwort-neu?n=${encodeURIComponent(x.name)}&g=${encodeURIComponent(x.geheimnis)}` }); } return ok(); }
    return ok({ ok: false });
  }
  if (o?.method === 'PUT') { datei = JSON.parse(String(o.body)).content; return new Response('{}'); }
  if (!datei) return new Response('', { status: 404 });
  return new Response(JSON.stringify({ content: datei, sha: 'x' }));
};
await benutzerSpeichern('Dani', 'altes-passwort-123', v);
const schluessel = await dienstEinrichten(URL, v);
pruef(!!schluessel && P.APP === 'https://caninickels-cpu.github.io/finanzen/', 'Google-Skript verbunden, App-Adresse hinterlegt');
let fremd = false; try { await dienstEinrichten(URL, v); } catch { fremd = true; }
pruef(fremd, 'Ein zweites Verbinden mit anderem Schlüssel wird abgelehnt');
await emailHinterlegen('Dani', 'Dani@Beispiel.de', v, { url: URL, schluessel });
await resetAnfordern('unbekannt@beispiel.de');
pruef(mails.length === 0, 'Unbekannte Adresse: keine E-Mail (und keine Fehlermeldung, die das verrät)');
await resetAnfordern('dani@beispiel.de');
pruef(mails.length === 1 && mails[0].link.startsWith('https://caninickels-cpu.github.io/finanzen/#/passwort-neu?n=Dani&g='), 'E-Mail mit Link verschickt');
const q = new URLSearchParams(mails[0].link.split('?')[1]);
const v2 = await resetEinloesen(q.get('n')!, q.get('g')!, 'neues-passwort-456');
pruef(v2.token === v.token && (await anmelden('Dani', 'neues-passwort-456')).token === v.token, 'Neues Passwort über den Link gesetzt – Anmeldung klappt');
let alt = false; try { await anmelden('Dani', 'altes-passwort-123'); } catch { alt = true; }
pruef(alt, 'Altes Passwort gilt nicht mehr');
let falsch = false; try { await resetEinloesen('Dani', 'falsches-geheimnis', 'xxxxxxxxxxxx'); } catch { falsch = true; }
pruef(falsch, 'Link mit falschem Geheimnis wird abgelehnt');
// Nach dem Einlösen erneuert die App das Geheimnis → alter Link ungültig
await emailHinterlegen('Dani', 'dani@beispiel.de', v2, { url: URL, schluessel });
let einmal = false; try { await resetEinloesen('Dani', q.get('g')!, 'noch-ein-passwort'); } catch { einmal = true; }
pruef(einmal, 'Der Link aus der E-Mail funktioniert nur einmal');
if (f) process.exit(1);
export {};
