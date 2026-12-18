/**
 * Belegfotos vor dem Ablegen verkleinern: Handyfotos (2–5 MB) werden auf höchstens 2000 Pixel
 * lange Kante als JPEG gespeichert (meist 200–500 KB). Der Beleg bleibt vollständig und gut lesbar
 * (GoBD: bildliche Übereinstimmung und Lesbarkeit). PDFs, XML und kleine Bilder bleiben unverändert.
 */
export const MAX_KANTE = 2000;
const SCHWELLE = 600_000; // kleinere Bilder nicht anfassen

export function sollVerkleinern(name: string, typ: string, groesse: number): boolean {
  return groesse > SCHWELLE && (/^image\/(jpeg|png|webp|heic|heif)$/i.test(typ) || /\.(jpe?g|png|webp|heic|heif)$/i.test(name));
}

export function zielGroesse(b: number, h: number, max = MAX_KANTE): { b: number; h: number } {
  const f = Math.min(1, max / Math.max(b, h));
  return { b: Math.round(b * f), h: Math.round(h * f) };
}

/** Gibt die verkleinerte Datei zurück – oder das Original, wenn der Browser das Bild nicht lesen kann oder es nichts bringt. */
export async function belegVerkleinern(datei: File): Promise<File> {
  if (!sollVerkleinern(datei.name, datei.type, datei.size)) return datei;
  try {
    const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const z = zielGroesse(bild.width, bild.height);
    const c = document.createElement('canvas'); c.width = z.b; c.height = z.h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, z.b, z.h); // PNG mit Transparenz → weißer Grund
    g.imageSmoothingQuality = 'high';
    g.drawImage(bild, 0, 0, z.b, z.h);
    bild.close?.();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.82));
    if (!blob || blob.size >= datei.size) return datei;
    const name = datei.name.replace(/\.[a-z0-9]{2,5}$/i, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: datei.lastModified });
  } catch {
    return datei;
  }
}
