// Täglicher Archiv-Abgleich (GoBD) – läuft auch, wenn niemand die App öffnet.
// Geplante Funktionen dürfen 30 Sekunden laufen: Was in einem Lauf nicht fertig wird, folgt beim nächsten
// Lauf oder beim nächsten Speichern in der App.
import { bereit } from '../../api/_kern.js';
import { abgleichen, konfigLaden, konfigSpeichern } from '../../api/archiv.js';

export default async () => {
  process.env.CDF_ABLAGE = 'netlify';
  await bereit();
  try {
    const r = await abgleichen(22000);
    console.log('archiv-nacht', JSON.stringify(r));
  } catch (e) {
    const k = await konfigLaden();
    k.letzterFehler = { am: new Date().toISOString(), text: e.message };
    await konfigSpeichern(k);
    console.error('archiv-nacht fehler', e.message);
  }
};
export const config = { schedule: '23 3 * * *' };
