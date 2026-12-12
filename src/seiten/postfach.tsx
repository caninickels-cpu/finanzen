import { useApp } from '../app';
import { Icon } from '../icons';
import type { MailEinstellung } from '../kern/typen';
import { ANLEITUNG } from './firmen';

/** Einmalige Einrichtung: App-Passwort des Absender-Postfachs als GitHub-Secret hinterlegen */
export function PostfachHinweis({ m }: { m: MailEinstellung }) {
  const { daten, melde } = useApp();
  const name = `MAIL_PASSWORT_${m.kennung}`;
  const link = `https://github.com/${daten.gh.v.owner}/${daten.gh.v.repo}/settings/secrets/actions/new`;
  return (
    <details class="postfach-hinweis">
      <summary>Erstes Mal von {m.adresse}? So richtest du den Versand einmalig ein</summary>
      <ol class="schritte" style="margin-top:10px">
        {ANLEITUNG[m.anbieter].schritte.map((x) => <li>{x}</li>)}
        <li><a href={link} target="_blank" rel="noopener">Hier bei GitHub ein „Secret“ anlegen</a> – Name:{' '}
          <button type="button" class="code-chip" onClick={() => navigator.clipboard?.writeText(name).then(() => melde('ok', 'Name kopiert.'), () => undefined)}>{name} <Icon n="kopie" groesse={13} /></button>
          , als Wert das Passwort einfügen, „Add secret“.</li>
      </ol>
      <p class="hilfe" style="margin:6px 0 0">Das Passwort liegt nur verschlüsselt bei GitHub – nie in der App. Danach gehen alle Mails direkt von {m.adresse} raus.</p>
    </details>
  );
}
