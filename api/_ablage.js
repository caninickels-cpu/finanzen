// Kleine private Ablage des Servers (Konten, verschlüsselter GitHub-Zugang, Server-Geheimnis, Fehlerprotokoll).
// Läuft auf Netlify (Netlify Blobs).
// Für lokale Tests: Dateien statt Cloud-Speicher (CDF_LOKAL_DATEI).

const LOKAL = process.env.CDF_LOKAL_DATEI;
const STORE = 'cd-finanzen';

export const aufNetlify = () => process.env.CDF_ABLAGE === 'netlify' || typeof globalThis.Netlify !== 'undefined';

function lokalerPfad(name) {
  if (name === 'zugang/konten.json') return LOKAL;
  return LOKAL.replace(/\.json$/, '-' + name.replace(/[^a-z0-9]+/gi, '_') + '.json');
}

let netlifyStore = null;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Netlify Blobs kann bei vielen gleichzeitigen Zugriffen kurz ablehnen – dann bis zu 3-mal neu versuchen */
async function mitWiederholung(fn) {
  let letzter;
  for (const warte of [0, 250, 800]) {
    if (warte) await pause(warte);
    // Nie endlos warten: ein einzelner Zugriff darf höchstens 4 s dauern, dann neuer Versuch
    try { return await Promise.race([fn(), pause(4000).then(() => { throw new Error('Ablage antwortet nicht'); })]); } catch (e) { letzter = e; }
  }
  throw letzter;
}
async function store() {
  if (!netlifyStore) {
    const { getStore } = await import('@netlify/blobs');
    netlifyStore = getStore({ name: STORE, consistency: 'strong' });
  }
  return netlifyStore;
}

/** Liest einen Eintrag als Text (oder null, wenn es ihn nicht gibt) */
export async function ablageLesen(name) {
  if (LOKAL) {
    const fs = await import('node:fs');
    const p = lokalerPfad(name);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  }
  return (await mitWiederholung(async () => (await store()).get(name, { type: 'text' }))) ?? null;
}

/** Schreibt einen Eintrag (Text) */
export async function ablageSchreiben(name, text) {
  if (LOKAL) { const fs = await import('node:fs'); fs.writeFileSync(lokalerPfad(name), text); return; }
  await mitWiederholung(async () => (await store()).set(name, text));
}
