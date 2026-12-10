import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) (globalThis as any).crypto = webcrypto;
const { verschluesseln, entschluesseln } = await import('../src/speicher/zugang');
let f = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) f++; };
const v = { token: 'github_pat_TEST123', owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' };
const e = await verschluesseln('Cani', 'sehr-langes-passwort', v, 1000);
pruef(!JSON.stringify(e).includes('github_pat'), 'Token steht nicht im Klartext in der Datei');
pruef((await entschluesseln('cani ', 'sehr-langes-passwort', e)).token === v.token, 'Richtiger Name (Groß/klein egal) + Passwort entschlüsselt');
let abgelehnt = 0;
for (const [n, p] of [['Cani', 'falsch-falsch-falsch'], ['Dani', 'sehr-langes-passwort']]) { try { await entschluesseln(n, p, e); } catch { abgelehnt++; } }
pruef(abgelehnt === 2, 'Falsches Passwort und falscher Name werden abgelehnt');
if (f) process.exit(1);
export {};
