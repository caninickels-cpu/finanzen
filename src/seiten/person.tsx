import { useState } from 'preact/hooks';
import { useApp } from '../app';
import type { Firma } from '../kern/typen';
import { Feld } from '../ui';
import { PinEinstellung } from './sperre';

/**
 * Ein Personen-Bereich (Daniela, Carsten) ist technisch weiter ein Eintrag unter firmen/<id>/ im Daten-Repository –
 * genutzt wird davon nur noch der Name, die PIN und das private Finanzbuch (privat.json).
 */
const LEER: Firma = {
  id: '', name: '', inhaber: '', strasse: '', plz: '', ort: '', land: 'DE', telefon: '', email: '', web: '',
  steuernummer: '', ustIdNr: '', kleinunternehmer: false, bank: '', iban: '', bic: '', praefix: 'RE', zahlungszielTage: 14, fusstext: '',
};

export function personVorlage(name: string, id: string): Firma {
  return { ...LEER, id, name, inhaber: name };
}

/** Einstellungen eines Personen-Bereichs: Name und PIN */
export function PersonEinstellungen() {
  const { daten, aktion, melde } = useApp();
  const f = daten.aktiv!.firma;
  const [name, setName] = useState(f.name);
  const speichern = async () => {
    const n = name.trim();
    if (!n) { melde('fehler', 'Bitte einen Namen eingeben.'); return; }
    if (await aktion('Speichere …', async () => { await daten.firmaSpeichern({ ...daten.aktiv!.firma, name: n, inhaber: n }); return true; })) melde('ok', 'Gespeichert.');
  };
  return (
    <>
      <div class="kopfzeile"><div><h1>Einstellungen</h1><p class="unter">Name und PIN für diesen Bereich</p></div></div>
      <div class="karte">
        <h2>Name</h2>
        <Feld label="Angezeigter Name" wert={name} setze={setName} />
        <button class="knopf" style="margin-top:12px" disabled={daten.nurLesen || name.trim() === f.name} onClick={speichern}>Speichern</button>
      </div>
      {!daten.nurLesen && <PinEinstellung />}
    </>
  );
}
