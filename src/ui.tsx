

export function datum(iso?: string): string {
  if (!iso) return '';
  const [j, m, t] = iso.slice(0, 10).split('-');
  return `${t}.${m}.${j}`;
}

export function herunterladen(bytes: Uint8Array | string, name: string, typ: string) {
  const blob = new Blob([bytes as BlobPart], { type: typ });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pdfUrl(bytes: Uint8Array): string {
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
}


export function Feld(p: {
  label: string;
  wert?: string | number;
  setze: (v: string) => void;
  typ?: string;
  breite?: number;
  pflicht?: boolean;
  platzhalter?: string;
  hilfe?: string;
  mehrzeilig?: boolean;
}) {
  return (
    <div class={`feld s${p.breite ?? 2}`}>
      <label>{p.label}{p.pflicht ? ' *' : ''}</label>
      {p.mehrzeilig ? (
        <textarea value={p.wert ?? ''} placeholder={p.platzhalter} onInput={(e) => p.setze((e.target as HTMLTextAreaElement).value)} />
      ) : (
        <input type={(p.typ ?? 'text') as any} value={p.wert ?? ''} placeholder={p.platzhalter} onInput={(e) => p.setze((e.target as HTMLInputElement).value)} />
      )}
      {p.hilfe && <span class="hilfe">{p.hilfe}</span>}
    </div>
  );
}

/** Kleine Umschalter oben auf zusammengehörenden Seiten (z. B. Ausgaben | E-Rechnungen empfangen) */
export function Unterreiter({ eintraege }: { eintraege: [pfad: string, text: string, zahl?: number][] }) {
  const jetzt = location.hash.slice(1).split('?')[0];
  return (
    <div class="unterreiter">
      {eintraege.map(([pfad, text, zahl]) => (
        <a href={`#${pfad}`} class={jetzt === pfad || jetzt.startsWith(pfad + '/') ? 'aktiv' : ''}>{text}{zahl ? <span class="zahl">{zahl}</span> : null}</a>
      ))}
    </div>
  );
}

