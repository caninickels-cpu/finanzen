import { loginEmail, versandPostfach } from '../kern/absender';
import { PostfachHinweis } from './postfach';
import { useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';

/** E-Mail-Versand für Angebote und Mahnungen (über den GitHub-Postausgang). */
export function MailSenden({ kennung, anhaenge, betreffStart, textStart, an: anStart, verlaufFilter }: {
  kennung: string; anhaenge: { pfad: string; name: string }[]; betreffStart: string; textStart: string; an?: string; verlaufFilter?: (betreff: string) => boolean;
}) {
  const { daten, aktion, melde } = useApp();
  const fd = daten.aktiv!;
  const [an, setAn] = useState(anStart ?? '');
  const [betreff, setBetreff] = useState(betreffStart);
  const [text, setText] = useState(textStart);
  const verlauf = fd.versand.filter((v) => v.rechnung === kennung && (!verlaufFilter || verlaufFilter(v.betreff ?? '')));
  const m = versandPostfach(fd.firma.mail, loginEmail());
  if (!m) return <p class="hilfe">Für den E-Mail-Versand bitte mit deiner E-Mail-Adresse anmelden oder unter Firma → „E-Mail-Versand“ ein Postfach eintragen. Bis dahin: PDF herunterladen und selbst verschicken.</p>;
  return (
    <form onSubmit={async (x) => {
      x.preventDefault();
      if (!an.includes('@')) return melde('fehler', 'Bitte eine gültige Empfänger-Adresse eingeben.');
      const ok = await aktion('Gebe E-Mail in den Versand …', async () => { await daten.mailSenden(kennung, { an, betreff, text, xml: false, anhaenge }); return true; });
      if (ok) melde('ok', 'Die E-Mail wird jetzt verschickt (ca. 1 Minute).');
    }}>
      {verlauf.map((v) => (
        <div class={`meldung mit-icon ${v.status === 'gesendet' ? 'ok' : v.status === 'fehler' ? 'fehler' : 'info'}`}>
          <Icon n={v.status === 'gesendet' ? 'haken' : v.status === 'fehler' ? 'kreuz' : 'uhr'} groesse={16} /> {v.status === 'gesendet' ? 'Gesendet' : v.status === 'fehler' ? 'Fehlgeschlagen' : 'Wird versendet …'} an {v.an} · {new Date(v.zeit).toLocaleString('de-DE')}
        </div>
      ))}
      <div class="raster">
        <div class="feld s6"><label>An</label><input type="email" multiple value={an} onInput={(x) => setAn((x.target as HTMLInputElement).value)} required /></div>
        <div class="feld s6"><label>Betreff</label><input type="text" value={betreff} onInput={(x) => setBetreff((x.target as HTMLInputElement).value)} /></div>
        <div class="feld s6"><label>Nachricht</label><textarea rows={6} value={text} onInput={(x) => setText((x.target as HTMLTextAreaElement).value)} /></div>
      </div>
      <p class="hilfe">Absender: <b>{m.adresse}</b>{m.vomLogin ? ' (dein Login)' : ''} · Anhang: {anhaenge.map((a) => a.name).join(', ')}</p>
      <button class="knopf"><Icon n="mail" groesse={18} /> Jetzt senden</button>
      <PostfachHinweis m={m} />
    </form>
  );
}
