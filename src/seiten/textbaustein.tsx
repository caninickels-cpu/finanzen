import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp } from '../app';
import { Icon } from '../icons';
import type { Firma } from '../kern/typen';
import { PLATZHALTER, TEXT_TITEL, VORSCHLAEGE, type TextArt } from '../kern/texte';

/** Textfeld mit Vorschlägen – frei änderbar, eigene Bausteine und Standard speicherbar. */
export function TextBaustein({ art, wert, setze, firma, platzhalter, klappbar }: { art: TextArt; wert: string; setze: (t: string) => void; firma: Firma; platzhalter?: string; klappbar?: boolean }) {
  const { daten, aktion, melde } = useApp();
  const [auf, setAuf] = useState(!klappbar);
  const [offen, setOffen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!offen) return;
    const zu = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOffen(false); };
    document.addEventListener('mousedown', zu);
    return () => document.removeEventListener('mousedown', zu);
  }, [offen]);
  const eigene = (firma.textBausteine ?? []).filter((b) => b.art === art);
  const firmaAendern = async (f: Firma, text: string) => {
    if (await aktion('Speichere …', async () => { await daten.firmaSpeichern(f, undefined); return true; })) melde('ok', text);
  };
  const waehle = (t: string) => { setze(t); setOffen(false); };
  const vorschau = (t: string) => (t.length > 110 ? t.slice(0, 110) + ' …' : t);

  if (!auf) return (
    <button type="button" class="text-zu" onClick={() => setAuf(true)}>
      <span class="titel">{TEXT_TITEL[art]}</span>
      <span class="vorschau">{wert.trim() ? wert.trim().split('\n')[0] : 'kein Text'}</span>
      <span class="aendern"><Icon n="stift" groesse={14} /> Bearbeiten</span>
    </button>
  );
  return (
    <div class="textfeld">
      <div class="textfeld-kopf">
        <span>{TEXT_TITEL[art]}</span>
        <div class="vorschlag-wrap" ref={box}>
          <button type="button" class="knopf text klein-knopf" onClick={() => setOffen(!offen)}><Icon n="stift" groesse={14} /> Vorschläge</button>
          {offen && (
            <div class="vorschlag-menue">
              {eigene.length > 0 && <div class="gruppe">Eigene Texte</div>}
              {eigene.map((b) => <button type="button" onClick={() => waehle(b.text)}>{vorschau(b.text)}</button>)}
              <div class="gruppe">Vorschläge</div>
              {VORSCHLAEGE[art].map((t) => <button type="button" onClick={() => waehle(t)}>{vorschau(t)}</button>)}
              <div class="trenn" />
              <button type="button" class="aktion" disabled={!wert.trim()} onClick={() => {
                setOffen(false);
                firmaAendern({ ...firma, textBausteine: [...(firma.textBausteine ?? []), { art, text: wert }] }, 'Als eigener Text gespeichert.');
              }}><Icon n="plus" groesse={14} /> Diesen Text als eigenen Vorschlag merken</button>
              <button type="button" class="aktion" onClick={() => {
                setOffen(false);
                firmaAendern({ ...firma, texte: { ...(firma.texte ?? {}), [art]: wert } }, 'Wird ab jetzt bei neuen Rechnungen vorausgefüllt.');
              }}><Icon n="haken" groesse={14} /> Als Standard für neue Rechnungen</button>
              <button type="button" class="aktion" onClick={() => waehle('')}><Icon n="kreuz" groesse={14} /> Text leeren (weglassen)</button>
              <div class="platzhalter-info">Platzhalter werden automatisch ersetzt: {PLATZHALTER.map(([p, t]) => <span title={t}>{p}</span>)}</div>
            </div>
          )}
        </div>
      </div>
      <textarea class="beleg-text" rows={Math.min(6, Math.max(2, wert.split('\n').length + 1))} value={wert} placeholder={platzhalter ?? 'Leer lassen = kein Text'}
        onInput={(e) => setze((e.target as HTMLTextAreaElement).value)} />
    </div>
  );
}
