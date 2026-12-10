/**
 * BIC und Bankname aus einer deutschen IBAN ermitteln.
 * Grundlage: Bankleitzahlendatei der Deutschen Bundesbank (über das MIT-lizenzierte Paket "schwifty"),
 * als public/blz-de.json mitgeliefert und erst bei Bedarf geladen.
 */
let tabelle: Promise<Record<string, [string, string]>> | undefined;

function laden() {
  tabelle ??= fetch(new URL('blz-de.json', document.baseURI)).then((r) => {
    if (!r.ok) throw new Error('Bankleitzahlen konnten nicht geladen werden.');
    return r.json();
  }).catch((e) => { tabelle = undefined; throw e; });
  return tabelle;
}

export function ibanGueltig(iban: string): boolean {
  const s = iban.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const umgestellt = s.slice(4) + s.slice(0, 4);
  let rest = 0;
  for (const z of umgestellt) {
    const n = z >= 'A' ? z.charCodeAt(0) - 55 : Number(z);
    rest = Number(String(rest) + String(n)) % 97;
  }
  return rest === 1;
}

/** Liefert BIC und Bankname zu einer gültigen deutschen IBAN – sonst undefined. */
export async function bankZuIban(iban: string): Promise<{ bic: string; bank: string } | undefined> {
  const s = iban.replace(/\s/g, '').toUpperCase();
  if (!s.startsWith('DE') || s.length !== 22 || !ibanGueltig(s)) return undefined;
  const t = await laden();
  const e = t[s.slice(4, 12)];
  return e ? { bic: e[0], bank: e[1] } : undefined;
}
