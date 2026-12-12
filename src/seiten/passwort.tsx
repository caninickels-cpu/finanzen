import { useState } from 'preact/hooks';
import { Icon } from '../icons';

/** Passwortfeld mit Auge-Knopf zum Anzeigen/Verbergen */
type Props = { value?: string; onInput?: (e: Event) => void; onKeyDown?: (e: KeyboardEvent) => void; [k: string]: unknown };
export function Passwort(props: Props) {
  const [sichtbar, setSichtbar] = useState(false);
  return (
    <span class="pw-feld">
      <input {...(props as Record<string, any>)} {...({ type: sichtbar ? 'text' : 'password', autoCapitalize: 'none', spellcheck: false } as Record<string, any>)} />
      <button type="button" class="pw-auge" tabIndex={-1} aria-label={sichtbar ? 'Passwort verbergen' : 'Passwort anzeigen'} aria-pressed={sichtbar}
        onMouseDown={(e) => e.preventDefault()} onClick={() => setSichtbar(!sichtbar)}>
        <Icon n={sichtbar ? 'augeZu' : 'auge'} groesse={19} />
      </button>
    </span>
  );
}
