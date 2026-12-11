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

// Benutzerverwaltung mit nachgebautem GitHub (zugang.json im App-Repository)
const { benutzerSpeichern, benutzerVorhanden, benutzerEntfernen, benutzerAnzahl, anmelden } = await import('../src/speicher/zugang');
(globalThis as any).location = { hostname: 'caninickels-cpu.github.io', pathname: '/finanzen/' };
let datei: string | null = null; let sha = 0;
(globalThis as any).fetch = async (url: string, o?: RequestInit) => {
  if (o?.method === 'PUT') { const b = JSON.parse(String(o.body)); datei = b.content; sha++; return new Response('{}', { status: 200 }); }
  if (!datei) return new Response('', { status: 404 });
  return new Response(JSON.stringify({ content: datei, sha: String(sha) }), { status: 200 });
};
await benutzerSpeichern('Cani', 'sehr-langes-passwort', v);
await benutzerSpeichern('Dani', 'danis-eigenes-pw', v);
pruef((await benutzerAnzahl()) === 2, 'Zwei Benutzer eingerichtet');
pruef(await benutzerVorhanden('dani') && !(await benutzerVorhanden('Oma')), 'Vorhandene Namen werden erkannt');
pruef((await anmelden('Dani', 'danis-eigenes-pw')).token === v.token, 'Dani meldet sich mit eigenem Passwort an – gleicher Datenzugang');
await benutzerEntfernen('Dani', v);
let weg = false; try { await anmelden('Dani', 'danis-eigenes-pw'); } catch { weg = true; }
pruef(weg && (await benutzerAnzahl()) === 1, 'Entfernter Benutzer kann sich nicht mehr anmelden');
let letzter = false; try { await benutzerEntfernen('Cani', v); } catch { letzter = true; }
pruef(letzter, 'Der letzte Benutzer kann nicht entfernt werden');
await benutzerSpeichern('Oma', 'nur-gucken-bitte', { ...v, rolle: 'betrachter' });
pruef((await anmelden('Oma', 'nur-gucken-bitte')).rolle === 'betrachter', 'Betrachter-Rolle steckt in der Anmeldung');
pruef((await anmelden('Cani', 'sehr-langes-passwort')).rolle === undefined, 'Bisherige Benutzer bleiben Admin');
const { codeErzeugen, codeSpeichern, hatCode, mitCodeNeuesPasswort } = await import('../src/speicher/zugang');
const code = codeErzeugen();
pruef(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/.test(code), 'Wiederherstellungscode hat das Format XXXXX-XXXXX-XXXXX-XXXXX');
pruef(!(await hatCode('Cani')), 'Ohne Code: hatCode = nein');
await codeSpeichern('Cani', code, v);
pruef(await hatCode('cani'), 'Code gespeichert');
let falsch = false; try { await mitCodeNeuesPasswort('Cani', 'AAAAA-BBBBB-CCCCC-DDDDD', 'ganz-neues-passwort'); } catch { falsch = true; }
pruef(falsch, 'Falscher Code wird abgelehnt');
const vNeu = await mitCodeNeuesPasswort('Cani', code.toLowerCase().replace(/-/g, ' '), 'ganz-neues-passwort');
pruef(vNeu.token === v.token && (await anmelden('Cani', 'ganz-neues-passwort')).token === v.token, 'Passwort vergessen: mit Code neues Passwort gesetzt, Anmeldung klappt');
let altWeg = false; try { await anmelden('Cani', 'sehr-langes-passwort'); } catch { altWeg = true; }
pruef(altWeg, 'Altes Passwort gilt nicht mehr');
pruef(await hatCode('Cani'), 'Code bleibt nach Passwortwechsel gültig');
const { Daten } = await import('../src/speicher/daten');
const d = new Daten({ v: { ...v, rolle: 'betrachter' } } as any, async () => ({}) as any, 'Oma');
let blockiert = ''; try { await d.einkaufAendern('Tee', (l) => l); } catch (x) { blockiert = (x as Error).message; }
pruef(blockiert.includes('Betrachter'), 'Betrachter kann nichts speichern');
if (f) process.exit(1);
export {};
