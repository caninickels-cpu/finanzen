// Kleine private Ablage des Servers (Konten, verschlüsselter GitHub-Zugang, Server-Geheimnis, Fehlerprotokoll).
// Läuft auf Vercel (privater Vercel-Blob).
// Für lokale Tests: Dateien statt Cloud-Speicher (CDF_LOKAL_DATEI).

const LOKAL = process.env.CDF_LOKAL_DATEI;

function lokalerPfad(name) {
  if (name === 'zugang/konten.json') return LOKAL;
  return LOKAL.replace(/\.json$/, '-' + name.replace(/[^a-z0-9]+/gi, '_') + '.json');
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Der Speicher kann bei vielen gleichzeitigen Zugriffen kurz ablehnen – dann neu versuchen */
async function mitWiederholung(fn) {
  let letzter;
  for (const warte of [0, 250, 800]) {
    if (warte) await pause(warte);
    // Nie endlos warten: ein einzelner Zugriff darf höchstens 8 s dauern, dann neuer Versuch
    try { return await Promise.race([fn(), pause(8000).then(() => { throw new Error('Ablage antwortet nicht'); })]); } catch (e) { letzter = e; }
  }
  throw letzter;
}

/** Liest einen Eintrag als Text (oder null, wenn es ihn nicht gibt) */
export async function ablageLesen(name) {
  if (LOKAL) {
    const fs = await import('node:fs');
    const p = lokalerPfad(name);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  }
  return mitWiederholung(async () => {
    const { get } = await import('@vercel/blob');
    const r = await get(name, { access: 'private', useCache: false }).catch((e) => { if (e?.name === 'BlobNotFoundError') return null; throw e; });
    return r ? await new Response(r.stream).text() : null;
  });
}

/** Schreibt einen Eintrag (Text) */
export async function ablageSchreiben(name, text) {
  if (LOKAL) { const fs = await import('node:fs'); fs.writeFileSync(lokalerPfad(name), text); return; }
  await mitWiederholung(async () => {
    const { put } = await import('@vercel/blob');
    await put(name, text, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' });
  });
}
