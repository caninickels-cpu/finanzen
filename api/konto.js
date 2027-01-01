// Anmeldung, Registrierung und Benutzerverwaltung für C&D Finanzen.
import crypto from 'node:crypto';
import { ablageLesen, ablageSchreiben } from './_ablage.js';
import {
  ALTE_APP, DATEN, Fehler, angemeldet, entsiegeln, antwortFehler, eigeneHerkunft, finde, githubPruefen, hashen, jsonKoerper, laden,
  normal, oeffentlich, passt, pruefeEingaben, sitzungLoeschen, sitzungSetzen, speichern, versiegeln, kontenAusSicherung, kontenSicherungPruefen,
} from './_kern.js';
import { bereit } from './_kern.js';

const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const neuerCode = () => [...crypto.randomBytes(12)].map((x) => CODE_ZEICHEN[x % 32]).join('').match(/.{4}/g).join('-');
const codeNormal = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  await bereit().catch(() => undefined); // Server-Geheimnis laden
  res.setHeader('Cache-Control', 'no-store');
  const aktion = new URL(req.url, 'https://x').searchParams.get('aktion') || 'status';
  // Umzug aus der bisherigen App (GitHub Pages): nur „einrichten“ darf von dort kommen
  if ((aktion === 'einrichten' || aktion === 'status') && req.headers.origin === ALTE_APP) {
    res.setHeader('Access-Control-Allow-Origin', ALTE_APP);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  try {
    if (req.method === 'GET' && aktion === 'status') {
      const a = await angemeldet(req);
      const d = a?.daten ?? (await laden());
      if (a) sitzungSetzen(res, a.konto); // verlängert sich bei jeder Nutzung
      return res.status(200).json({
        server: true,
        eingerichtet: !!d.token && d.konten.length > 0,
        ich: a ? oeffentlich(a.konto) : null,
        daten: a ? { owner: DATEN.owner, repo: DATEN.repo, branch: DATEN.branch } : null,
      });
    }
    if (req.method === 'GET' && aktion === 'fehlerprotokoll') {
      // Für die monatliche Kontrolle/Fehlersuche: nur Zeit, Stelle und Fehlerart – keine Daten
      return res.status(200).json({ fehler: JSON.parse((await ablageLesen('zugang/fehler.json')) || '[]') });
    }
    if (req.method === 'GET' && aktion === 'selbsttest') {
      // Prüft, ob der Server speichern und lesen kann (schreibt nur eine Testdatei)
      const t = new Date().toISOString();
      await ablageSchreiben('zugang/selbsttest.json', JSON.stringify({ t }));
      const ok = JSON.parse((await ablageLesen('zugang/selbsttest.json')) || '{}').t === t;
      // Prüft zusätzlich echt, was angemeldete Benutzer brauchen – ohne Daten zu zeigen:
      // GitHub-Zugang entschlüsselbar und mit Schreibrecht auf „rechnungen-daten“
      const d = await laden();
      let github = false;
      const konten = d.konten.length;
      try { if (d.token) { await githubPruefen(entsiegeln(d.token)); github = true; } } catch { github = false; }
      // Sicherung der Logins anlegen, falls es noch keine gibt
      if (github) await kontenSicherungPruefen(d).catch(() => undefined);
      const alles = ok && github && konten > 0;
      return res.status(alles ? 200 : 500).json({ speichern: ok, geheimnis: true, ort: process.env.VERCEL ? 'vercel' : 'lokal', github, benutzer: konten });
    }
    if (req.method !== 'POST' && !(req.method === 'GET' && aktion === 'konten')) throw new Fehler(405, 'Ungültige Anfrage.');
    if (req.method === 'POST' && !eigeneHerkunft(req, aktion === 'einrichten')) throw new Fehler(403, 'Ungültige Herkunft.');

    if (aktion === 'einrichten') {
      const b = await jsonKoerper(req);
      const d = await laden();
      if (d.token && d.konten.length) throw new Fehler(409, 'Die App ist schon eingerichtet. Bitte normal anmelden oder registrieren.');
      pruefeEingaben(b);
      const token = String(b.token ?? '').trim();
      await githubPruefen(token);
      // Gibt es gesicherte Logins (z. B. nach einem Umzug)? Dann alle zurückholen – niemand muss sich neu registrieren
      const gesichert = await kontenAusSicherung(token);
      if (gesichert?.length) {
        const vorhanden = finde({ konten: gesichert }, b.email) ?? finde({ konten: gesichert }, b.name);
        if (vorhanden && !passt(String(b.passwort ?? ''), vorhanden)) throw new Fehler(401, 'Für diese E-Mail gibt es schon ein gesichertes Login – bitte dessen bisheriges Passwort eingeben.');
        const konto = vorhanden ?? { id: crypto.randomUUID(), email: normal(b.email), name: String(b.name).trim(), rolle: 'admin', erstellt: new Date().toISOString(), ...hashen(String(b.passwort)) };
        await speichern({ ...d, token: versiegeln(token), konten: vorhanden ? gesichert : [...gesichert, konto] });
        sitzungSetzen(res, konto);
        return res.status(200).json({ ok: true, ich: oeffentlich(konto), wiederhergestellt: gesichert.length });
      }
      const konto = { id: crypto.randomUUID(), email: normal(b.email), name: String(b.name).trim(), rolle: 'admin', erstellt: new Date().toISOString(), ...hashen(String(b.passwort)) };
      await speichern({ ...d, token: versiegeln(token), konten: [konto] });
      sitzungSetzen(res, konto);
      return res.status(200).json({ ok: true, ich: oeffentlich(konto) });
    }

    if (aktion === 'anmelden') {
      const b = await jsonKoerper(req);
      const d = await laden();
      const konto = finde(d, b.kennung);
      if (!konto || !passt(String(b.passwort ?? ''), konto)) { await warte(700); throw new Fehler(401, 'E-Mail/Benutzername oder Passwort ist falsch.'); }
      sitzungSetzen(res, konto);
      return res.status(200).json({ ok: true, ich: oeffentlich(konto) });
    }

    if (aktion === 'abmelden') { sitzungLoeschen(res); return res.status(200).json({ ok: true }); }

    if (aktion === 'registrieren') {
      const b = await jsonKoerper(req);
      pruefeEingaben(b);
      const d = await laden();
      const e = d.einladung;
      const ok = e && passt(codeNormal(b.code), e);
      if (!ok) { await warte(700); throw new Fehler(400, d.einladung ? 'Der Einladungscode stimmt nicht.' : 'Es gibt gerade keinen Einladungscode. Bitte in der App unter Zahnrad → „Person einladen“ einen erstellen lassen.'); }
      const vorhanden = d.konten.find((k) => normal(k.email) === normal(b.email));
      const nameBelegt = d.konten.find((k) => normal(k.name) === normal(b.name) && k !== vorhanden);
      if (nameBelegt) throw new Fehler(409, `Den Benutzernamen „${String(b.name).trim()}“ hat schon jemand anderes. Bitte einen anderen wählen.`);
      let konto;
      if (vorhanden) { Object.assign(vorhanden, { name: String(b.name).trim(), ...hashen(String(b.passwort)) }); konto = vorhanden; } // = Passwort vergessen
      else { konto = { id: crypto.randomUUID(), email: normal(b.email), name: String(b.name).trim(), rolle: e.rolle === 'betrachter' ? 'betrachter' : 'admin', erstellt: new Date().toISOString(), ...hashen(String(b.passwort)) }; d.konten.push(konto); }
      await speichern(d);
      sitzungSetzen(res, konto);
      return res.status(200).json({ ok: true, ich: oeffentlich(konto), neu: !vorhanden });
    }

    // ---- ab hier nur angemeldet ----
    const a = await angemeldet(req);
    if (!a) throw new Fehler(401, 'Bitte neu anmelden.');
    const { konto, daten: d } = a;
    const admin = konto.rolle === 'admin';

    if (aktion === 'passwort') {
      const b = await jsonKoerper(req);
      if (!passt(String(b.alt ?? ''), konto)) throw new Fehler(400, 'Das bisherige Passwort ist falsch.');
      if (String(b.neu ?? '').length < 10) throw new Fehler(400, 'Das neue Passwort braucht mindestens 10 Zeichen.');
      Object.assign(konto, hashen(String(b.neu)));
      await speichern(d);
      return res.status(200).json({ ok: true });
    }
    if (!admin) throw new Fehler(403, 'Dafür brauchst du Admin-Rechte.');

    if (aktion === 'konten') return res.status(200).json({ konten: d.konten.map(oeffentlich), einladung: !!d.einladung });
    if (aktion === 'einladen') {
      const code = neuerCode();
      const b = await jsonKoerper(req);
      d.einladung = { ...hashen(codeNormal(code)), erstellt: new Date().toISOString(), von: konto.email, rolle: b.rolle === 'betrachter' ? 'betrachter' : 'admin' };
      await speichern(d);
      return res.status(200).json({ code });
    }
    if (aktion === 'einladungLoeschen') { d.einladung = null; await speichern(d); return res.status(200).json({ ok: true }); }
    if (aktion === 'entfernen') {
      const b = await jsonKoerper(req);
      const k = finde(d, b.kennung);
      if (!k) throw new Fehler(404, 'Diesen Benutzer gibt es nicht.');
      if (k.id === konto.id) throw new Fehler(400, 'Du kannst dich nicht selbst entfernen.');
      d.konten = d.konten.filter((x) => x.id !== k.id);
      await speichern(d);
      return res.status(200).json({ ok: true });
    }
    if (aktion === 'schluessel') {
      const b = await jsonKoerper(req);
      const token = String(b.token ?? '').trim();
      await githubPruefen(token);
      d.token = versiegeln(token);
      await speichern(d);
      return res.status(200).json({ ok: true });
    }
    throw new Fehler(404, 'Unbekannte Aktion.');
  } catch (e) { return antwortFehler(res, e); }
}
