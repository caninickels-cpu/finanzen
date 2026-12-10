const speicher = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => speicher.set(k, v), removeItem: (k: string) => speicher.delete(k) };
const { einrichten, entsperren, geraetEingerichtet } = await import('../src/speicher/schloss');
let fehler = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) fehler++; };
await einrichten({ token: 'github_pat_GEHEIM123', owner: 'o', repo: 'r', branch: 'main' }, 'Sonnenblume42', 'Daniela');
const roh = JSON.stringify(geraetEingerichtet());
pruef(!roh.includes('GEHEIM123'), 'Token liegt nicht im Klartext im Speicher');
const { v, person } = await entsperren('Sonnenblume42');
pruef(v.token === 'github_pat_GEHEIM123' && person === 'Daniela', 'Richtiges Passwort entschlüsselt den Token');
let abgelehnt = false;
try { await entsperren('falsch'); } catch (e) { abgelehnt = (e as Error).message.includes('falsch'); }
pruef(abgelehnt, 'Falsches Passwort wird abgelehnt');
process.exit(fehler ? 1 : 0);
export {};
