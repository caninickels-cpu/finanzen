import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { GitHubSpeicher } from '../speicher/github';
import { benutzerSpeichern, MIN_LAENGE } from '../speicher/zugang';
import { Feld } from '../ui';

/** Benutzer anlegen (z. B. für Daniela) oder Passwort ändern – mit dem Schlüssel der laufenden Sitzung. */
export function ZugangSeite() {
  const { daten, aktion, melde } = useApp();
  const [name, setName] = useState(localStorage.getItem('finanzen.benutzer') ?? '');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState<string>();
  const gh = daten.gh instanceof GitHubSpeicher ? daten.gh : undefined;
  return (
    <div class="einzeln" style="max-width:620px">
      <h1>Benutzer & Passwort</h1>
      <p class="unter">Neuen Benutzer anlegen (z. B. einen eigenen für Daniela) oder ein Passwort ändern. Gilt sofort auf allen Geräten.</p>
      {!gh ? <div class="meldung info" style="margin-top:20px">Im Demo-Modus nicht verfügbar.</div> : (
        <form class="karte" style="margin-top:20px" onSubmit={async (e) => {
          e.preventDefault(); setFehler(undefined);
          if (pw1.length < MIN_LAENGE) return setFehler(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
          if (pw1 !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein.');
          let msg: string | undefined;
          const ok = await aktion('Speichere Anmeldung …', async () => {
            try { await benutzerSpeichern(name, pw1, gh.v); return true; } catch (x) { msg = (x as Error).message; throw x; }
          });
          if (ok) { melde('ok', `Anmeldung für „${name.trim()}“ gespeichert.`); setPw1(''); setPw2(''); } else setFehler(msg);
        }}>
          {fehler && <div class="meldung fehler">{fehler}</div>}
          <div class="raster">
            <Feld label="Benutzername" wert={name} setze={setName} breite={6} hilfe="Gleicher Name = Passwort ändern · neuer Name = weiterer Benutzer" />
            <div class="feld s3"><label>Neues Passwort (mind. {MIN_LAENGE} Zeichen)</label><input type="password" value={pw1} onInput={(e) => setPw1((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
            <div class="feld s3"><label>Wiederholen</label><input type="password" value={pw2} onInput={(e) => setPw2((e.target as HTMLInputElement).value)} autoComplete="new-password" required /></div>
          </div>
          <button class="knopf gross" style="margin-top:18px">Speichern</button>
        </form>
      )}
    </div>
  );
}
