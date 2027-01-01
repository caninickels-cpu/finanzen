// Start der App in EINER Anfrage: Anmeldung prüfen, gemeinsame Daten (Zuhause) und das eigene private Buch.
// Vorher waren es rund 15 einzelne Anfragen – das hat das Öffnen der App sehr langsam gemacht.
import { DATEN, Fehler, angemeldet, antwortFehler, entsiegeln, kontenSicherungPruefen, oeffentlich, sitzungSetzen } from './_kern.js';
import { bereit } from './_kern.js';
import { privatStandLaden } from './privat.js';

const NOETIG = (p) => p.startsWith('haushalt/') && p.endsWith('.json') || /^firmen\/[^/]+\/firma\.json$/.test(p);

async function gh(token, pfad) {
  const r = await fetch(`https://api.github.com/repos/${DATEN.owner}/${DATEN.repo}${pfad}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Fehler(502, `GitHub antwortet nicht (${r.status}).`);
  return r.json();
}

export default async function handler(req, res) {
  await bereit().catch(() => undefined); // Server-Geheimnis laden
  res.setHeader('Cache-Control', 'no-store');
  try {
    const a = await angemeldet(req);
    if (!a) throw new Fehler(401, 'Bitte neu anmelden.');
    sitzungSetzen(res, a.konto);
    if (!a.daten.token) throw new Fehler(503, 'Der GitHub-Zugang ist noch nicht eingerichtet.');
    const token = entsiegeln(a.daten.token);
    const [repo, privat] = await Promise.all([
      (async () => {
        const ref = await gh(token, `/git/ref/heads/${DATEN.branch}`);
        const commit = await gh(token, `/git/commits/${ref.object.sha}`);
        const baum = await gh(token, `/git/trees/${commit.tree.sha}?recursive=1`);
        const dateien = baum.tree.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]);
        const inhalte = Object.fromEntries(await Promise.all(dateien.filter(([p]) => NOETIG(p)).map(async ([, sha]) => [sha, (await gh(token, `/git/blobs/${sha}`)).content.replace(/\n/g, '')])));
        return { kopf: ref.object.sha, baum: commit.tree.sha, dateien, inhalte };
      })(),
      privatStandLaden(a.konto, a.daten),
      kontenSicherungPruefen(a.daten).catch(() => undefined),
    ]);
    return res.status(200).json({ ich: oeffentlich(a.konto), daten: { owner: DATEN.owner, repo: DATEN.repo, branch: DATEN.branch }, ...repo, privat });
  } catch (e) {
    return antwortFehler(res, e);
  }
}
