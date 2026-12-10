/**
 * Sichtbares Rechnungs-PDF (DIN 5008, Fensterumschlag-tauglich).
 * Schriften werden eingebettet – Voraussetzung für PDF/A-3 (ZUGFeRD).
 */
import { PDFDocument, rgb, degrees, type PDFFont, type PDFPage } from '@cantoo/pdf-lib';
import * as fontkit from 'fontkit';
import type { Firma, Kunde, Rechnung } from './typen';
import { einheitText } from './typen';
import { euro, kategorieVon, mengeDe, prozentSkaliert, satzText, summen, zeileNettoCent, zeileRabattCent } from './betraege';
import { LAENDER, steuerfallInfo } from './typen';
import { fuelle } from './texte';
import { datumDe, KLEINUNTERNEHMER_HINWEIS } from './erechnung';

export interface Schriften {
  normal: Uint8Array;
  fett: Uint8Array;
}

const MM = 72 / 25.4;
const A4 = { b: 210 * MM, h: 297 * MM };
const LINKS = 25 * MM;
const RECHTS = 20 * MM;
const INHALT_B = A4.b - LINKS - RECHTS;
const UNTEN = 32 * MM;
const AKZENT_STANDARD = rgb(0.122, 0.227, 0.373);
const GRAU = rgb(0.4, 0.4, 0.4);
const LINIE = rgb(0.85, 0.85, 0.85);
const SCHWARZ = rgb(0.1, 0.1, 0.1);

interface Kontext {
  doc: PDFDocument;
  seite: PDFPage;
  y: number;
  n: PDFFont;
  f: PDFFont;
  seiten: PDFPage[];
  kopfFuss: (s: PDFPage, erste: boolean) => void;
}

function umbrechen(text: string, font: PDFFont, groesse: number, breite: number): string[] {
  const out: string[] = [];
  for (const absatz of (text || '').split(/\r?\n/)) {
    let zeile = '';
    for (const wort of absatz.split(/\s+/)) {
      const probe = zeile ? `${zeile} ${wort}` : wort;
      if (font.widthOfTextAtSize(probe, groesse) <= breite) zeile = probe;
      else {
        if (zeile) out.push(zeile);
        // überlange Wörter hart trennen
        let w = wort;
        while (font.widthOfTextAtSize(w, groesse) > breite && w.length > 1) {
          let i = w.length;
          while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), groesse) > breite) i--;
          out.push(w.slice(0, i));
          w = w.slice(i);
        }
        zeile = w;
      }
    }
    out.push(zeile);
  }
  return out;
}

function rechtsbuendig(s: PDFPage, text: string, xRechts: number, y: number, font: PDFFont, groesse: number, farbe = SCHWARZ) {
  s.drawText(text, { x: xRechts - font.widthOfTextAtSize(text, groesse), y, size: groesse, font, color: farbe });
}

function platz(k: Kontext, hoehe: number) {
  if (k.y - hoehe < UNTEN) {
    k.seite = k.doc.addPage([A4.b, A4.h]);
    k.seiten.push(k.seite);
    k.kopfFuss(k.seite, false);
    k.y = A4.h - 30 * MM;
  }
}

export async function erzeugeRechnungsPdf(
  r: Rechnung,
  firma: Firma,
  kunde: Kunde | undefined,
  schriften: Schriften,
  optionen: { entwurf?: boolean; logo?: Uint8Array; logoTyp?: 'png' | 'jpg'; brief?: Brief } = {},
): Promise<Uint8Array> {
  const istAngebot = r.art === 'angebot';
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const n = await doc.embedFont(schriften.normal, { subset: true });
  const f = await doc.embedFont(schriften.fett, { subset: true });
  const titelText = optionen.brief ? optionen.brief.titel : r.art === 'storno' ? `Stornorechnung ${r.nummer ?? ''}` : istAngebot ? `Angebot ${r.nummer ?? '(Entwurf)'}` : `Rechnung ${r.nummer ?? '(Entwurf)'}`;
  doc.setTitle(titelText);
  doc.setAuthor(firma.name);
  doc.setLanguage('de-DE');
  doc.setCreator('Finanzen Cani & Dani');

  const hex = /^#?([0-9a-f]{6})$/i.exec(firma.farbe ?? '')?.[1];
  const AKZENT = hex ? rgb(parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255) : AKZENT_STANDARD;
  const logo = optionen.logo
    ? optionen.logoTyp === 'jpg' ? await doc.embedJpg(optionen.logo) : await doc.embedPng(optionen.logo)
    : undefined;
  const klein = firma.kleinunternehmer;
  const k0 = kunde ?? ({ name: '(kein Kunde gewählt)', strasse: '', plz: '', ort: '', land: 'DE' } as Kunde);

  const kopfFuss = (s: PDFPage, erste: boolean) => {
    // Logo bzw. Firmenname oben rechts
    if (logo) {
      const max = { b: 60 * MM, h: 22 * MM };
      const fkt = Math.min(max.b / logo.width, max.h / logo.height);
      s.drawImage(logo, { x: A4.b - RECHTS - logo.width * fkt, y: A4.h - 12 * MM - logo.height * fkt, width: logo.width * fkt, height: logo.height * fkt });
      if (erste && firma.kopfzeile) {
        firma.kopfzeile.split(/\r?\n/).slice(0, 3).forEach((z, i) => rechtsbuendig(s, z, A4.b - RECHTS, A4.h - 12 * MM - logo.height * fkt - 4.5 * MM - i * 3.8 * MM, n, 8, GRAU));
      }
    } else if (erste) {
      rechtsbuendig(s, firma.name, A4.b - RECHTS, A4.h - 22 * MM, f, 14, AKZENT);
      (firma.kopfzeile ?? '').split(/\r?\n/).filter(Boolean).slice(0, 3).forEach((z, i) => rechtsbuendig(s, z, A4.b - RECHTS, A4.h - 27.5 * MM - i * 3.8 * MM, n, 8, GRAU));
    }
    // Fußzeile mit Pflichtangaben
    s.drawLine({ start: { x: LINKS, y: 27 * MM }, end: { x: A4.b - RECHTS, y: 27 * MM }, thickness: 0.4, color: LINIE });
    const iban = firma.iban ? 'IBAN ' + firma.iban.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim() : '';
    const eigene = (firma.fussSpalten ?? []).some((x) => x?.trim());
    const spalten = eigene
      ? [0, 1, 2, 3].map((i) => (firma.fussSpalten?.[i] ?? '').split(/\r?\n/).slice(0, 5))
      : standardFussSpalten(firma).map((x) => x.split('\n'));
    void iban;
    const anteile = [0.24, 0.21, 0.33, 0.22];
    let x = LINKS;
    spalten.forEach((sp, i) => {
      let y = 23.5 * MM;
      const sb = INHALT_B * anteile[i];
      for (const z of sp.filter(Boolean)) {
        let g = 6.6;
        while (g > 5 && n.widthOfTextAtSize(z, g) > sb - 4) g -= 0.2;
        s.drawText(z, { x, y, size: g, font: n, color: GRAU });
        y -= 3.2 * MM;
      }
      x += sb;
    });
    if (optionen.entwurf) {
      s.drawText('ENTWURF', { x: 45 * MM, y: 90 * MM, size: 90, font: f, color: rgb(0.85, 0.1, 0.1), opacity: 0.1, rotate: degrees(45) });
    }
  };

  const seite = doc.addPage([A4.b, A4.h]);
  const k: Kontext = { doc, seite, y: 0, n, f, seiten: [seite], kopfFuss };
  kopfFuss(seite, true);

  // Absenderzeile + Anschriftfeld (DIN 5008 Form B)
  const absender = standardAbsenderZeile(firma, true);
  seite.drawText(absender, { x: LINKS, y: A4.h - 50 * MM, size: 7, font: n, color: GRAU, maxWidth: 85 * MM });
  seite.drawLine({ start: { x: LINKS, y: A4.h - 51 * MM }, end: { x: LINKS + 85 * MM, y: A4.h - 51 * MM }, thickness: 0.3, color: GRAU });
  let y = A4.h - 57 * MM;
  const adr = [k0.name, k0.zusatz, k0.strasse, `${k0.plz} ${k0.ort}`.trim(), k0.land && k0.land !== 'DE' ? (LAENDER[k0.land.toUpperCase()] ?? k0.land).toUpperCase() : ''].filter(Boolean) as string[];
  for (const z of adr) {
    seite.drawText(z, { x: LINKS, y, size: 10, font: n, color: SCHWARZ, maxWidth: 85 * MM });
    y -= 4.6 * MM;
  }

  // Infoblock rechts
  const info: [string, string][] = optionen.brief ? [...optionen.brief.info] : istAngebot ? [
    ['Angebotsnr.', r.nummer ?? '— (beim Fertigstellen)'],
    ['Angebotsdatum', datumDe(r.datum)],
    ...(r.gueltigBis ? [['Gültig bis', datumDe(r.gueltigBis)] as [string, string]] : []),
  ] : [
    ['Rechnungsnr.', r.nummer ?? '— (beim Ausstellen)'],
    ['Rechnungsdatum', datumDe(r.datum)],
  ];
  const bis = r.leistungBis || r.leistungVon;
  if (optionen.brief || istAngebot) { if (r.leistungVon) info.push(['Leistungszeitraum', bis && bis !== r.leistungVon ? `${datumDe(r.leistungVon)} – ${datumDe(bis)}` : datumDe(r.leistungVon)]); }
  else if (r.leistungVon && bis !== r.leistungVon) info.push(['Leistungszeitraum', `${datumDe(r.leistungVon)} – ${datumDe(bis!)}`]);
  else info.push(['Leistungsdatum', datumDe(r.leistungVon || r.datum)]);
  if (k0.kundennummer) info.push(['Kundennr.', k0.kundennummer]);
  if (r.ihreReferenz) info.push(['Ihre Referenz', r.ihreReferenz]);
  if (k0.leitwegId) info.push(['Leitweg-ID', k0.leitwegId]);
  if (k0.ustIdNr) info.push(['USt-IdNr. Kunde', k0.ustIdNr]);
  const xl = A4.b - RECHTS - 68 * MM;
  y = A4.h - 57 * MM; // gleiche Höhe wie die erste Zeile der Empfängeranschrift
  for (const [a, b] of info) {
    seite.drawText(a, { x: xl, y, size: 8.5, font: n, color: GRAU });
    rechtsbuendig(seite, b, A4.b - RECHTS, y, /nr\.$/.test(a) && !a.includes('Kunden') ? f : n, 8.5);
    y -= 4.4 * MM;
  }

  // Titel
  k.y = A4.h - 100 * MM;
  let titel: string;
  if (optionen.brief) titel = optionen.brief.titel;
  else if (r.art === 'storno') titel = `Stornorechnung zu Rechnung ${r.bezug?.nummer ?? ''}`;
  else { const wort = istAngebot ? 'Angebot' : 'Rechnung'; titel = r.betreff ? `${wort} – ${r.betreff}` : wort; }
  for (const z of umbrechen(titel, f, 15, INHALT_B)) {
    seite.drawText(z, { x: LINKS, y: k.y, size: 15, font: f, color: AKZENT });
    k.y -= 19;
  }
  k.y -= 6;
  if (optionen.brief) {
    const b = optionen.brief;
    const absatz = (t: string) => {
      for (const z of umbrechen(t, n, 9.5, INHALT_B)) { platz(k, 13); k.seite.drawText(z, { x: LINKS, y: k.y, size: 9.5, font: n, color: SCHWARZ }); k.y -= 13; }
      k.y -= 6;
    };
    if (b.vorText.trim()) absatz(b.vorText);
    k.y -= 4;
    platz(k, 22);
    k.seite.drawRectangle({ x: LINKS, y: k.y - 5, width: INHALT_B, height: 17, color: AKZENT });
    k.seite.drawText('Beschreibung', { x: LINKS + 4, y: k.y, size: 8.5, font: f, color: rgb(1, 1, 1) });
    rechtsbuendig(k.seite, 'Betrag', LINKS + INHALT_B - 4, k.y, f, 8.5, rgb(1, 1, 1));
    k.y -= 20;
    for (const [a, w] of b.zeilen) {
      platz(k, 16);
      k.seite.drawText(a, { x: LINKS + 4, y: k.y, size: 9.5, font: n, color: SCHWARZ, maxWidth: INHALT_B - 40 * MM });
      rechtsbuendig(k.seite, w, LINKS + INHALT_B - 4, k.y, n, 9.5);
      k.y -= 8;
      k.seite.drawLine({ start: { x: LINKS, y: k.y + 3 }, end: { x: LINKS + INHALT_B, y: k.y + 3 }, thickness: 0.3, color: LINIE });
      k.y -= 10;
    }
    const xs = LINKS + INHALT_B - 95 * MM;
    k.seite.drawLine({ start: { x: xs, y: k.y + 8 }, end: { x: LINKS + INHALT_B, y: k.y + 8 }, thickness: 0.8, color: AKZENT });
    k.y -= 6;
    k.seite.drawText(b.summe[0], { x: xs, y: k.y, size: 10.5, font: f, color: SCHWARZ });
    rechtsbuendig(k.seite, b.summe[1], LINKS + INHALT_B - 4, k.y, f, 10.5);
    k.y -= 28;
    if (b.nachText.trim()) absatz(b.nachText);
    const gesamtB = k.seiten.length;
    k.seiten.forEach((s, i) => rechtsbuendig(s, `Seite ${i + 1} von ${gesamtB}`, A4.b - RECHTS, 8 * MM, n, 7, GRAU));
    return await doc.save({ useObjectStreams: false });
  }
  const tw = { r, firma, kunde: k0, bruttoCent: summen(r, firma.kleinunternehmer).bruttoCent };
  if (r.einleitung?.trim()) {
    for (const z of umbrechen(fuelle(r.einleitung, tw), n, 9.5, INHALT_B)) {
      platz(k, 13);
      k.seite.drawText(z, { x: LINKS, y: k.y, size: 9.5, font: n, color: SCHWARZ });
      k.y -= 13;
    }
    k.y -= 8;
  }

  // Positionstabelle
  const kat = kategorieVon(r, klein);
  const fall = steuerfallInfo(r.steuerfall);
  const mitUst = kat === 'S' && new Set(r.positionen.map((p) => Number(p.ustSatz))).size > 1;
  const sp = mitUst
    ? { pos: 0, besch: 12 * MM, menge: INHALT_B - 64 * MM, preis: INHALT_B - 40 * MM, ust: INHALT_B - 26 * MM, ges: INHALT_B }
    : { pos: 0, besch: 12 * MM, menge: INHALT_B - 52 * MM, preis: INHALT_B - 28 * MM, ust: 0, ges: INHALT_B };
  const beschBreite = sp.menge - sp.besch - 22 * MM;
  const tabKopf = () => {
    platz(k, 22);
    k.seite.drawRectangle({ x: LINKS, y: k.y - 5, width: INHALT_B, height: 17, color: AKZENT });
    const w = rgb(1, 1, 1);
    k.seite.drawText('Pos.', { x: LINKS + 4, y: k.y, size: 8.5, font: f, color: w });
    k.seite.drawText('Beschreibung', { x: LINKS + sp.besch, y: k.y, size: 8.5, font: f, color: w });
    rechtsbuendig(k.seite, 'Menge', LINKS + sp.menge, k.y, f, 8.5, w);
    rechtsbuendig(k.seite, 'Einzelpreis', LINKS + sp.preis, k.y, f, 8.5, w);
    if (mitUst) rechtsbuendig(k.seite, 'USt.', LINKS + sp.ust, k.y, f, 8.5, w);
    rechtsbuendig(k.seite, 'Gesamt', LINKS + sp.ges - 4, k.y, f, 8.5, w);
    k.y -= 20;
  };
  tabKopf();
  r.positionen.forEach((p, i) => {
    const zeilen = umbrechen(p.beschreibung, n, 9, beschBreite);
    if (prozentSkaliert(p.rabattProzent)) zeilen.push(`abzgl. ${p.rabattProzent!.replace('.', ',')} % Rabatt (${euro(-zeileRabattCent(p))})`);
    const hoehe = zeilen.length * 11.5 + 8;
    const seiteVorher = k.seite;
    platz(k, hoehe);
    if (k.seite !== seiteVorher) tabKopf();
    const s = k.seite;
    s.drawText(String(i + 1), { x: LINKS + 4, y: k.y, size: 9, font: n, color: SCHWARZ });
    zeilen.forEach((z, j) => s.drawText(z, { x: LINKS + sp.besch, y: k.y - j * 11.5, size: 9, font: j === 0 ? n : n, color: j === 0 ? SCHWARZ : GRAU }));
    rechtsbuendig(s, `${mengeDe(p.menge)} ${einheitText(p.einheit)}`, LINKS + sp.menge, k.y, n, 9);
    rechtsbuendig(s, euro(p.einzelpreisCent), LINKS + sp.preis, k.y, n, 9);
    if (mitUst) rechtsbuendig(s, `${satzText(Number(p.ustSatz))} %`, LINKS + sp.ust, k.y, n, 9);
    rechtsbuendig(s, euro(zeileNettoCent(p)), LINKS + sp.ges - 4, k.y, n, 9);
    k.y -= hoehe - 4;
    s.drawLine({ start: { x: LINKS, y: k.y + 4 }, end: { x: LINKS + INHALT_B, y: k.y + 4 }, thickness: 0.3, color: LINIE });
    k.y -= 8;
  });

  // Summen
  const sm = summen(r, klein);
  const zeilen: [string, string, boolean][] = [];
  if (sm.rabattCent) {
    zeilen.push(['Zwischensumme', euro(sm.positionenCent), false]);
    const rt = r.rabatt?.text?.trim() || 'Rabatt';
    zeilen.push([r.rabatt?.art === 'prozent' ? `abzgl. ${rt} ${r.rabatt.wert.replace('.', ',')} %` : `abzgl. ${rt}`, euro(-sm.rabattCent), false]);
  }
  if (klein || r.steuerfall === 'differenz') zeilen.push(['Gesamtbetrag', euro(sm.bruttoCent), true]);
  else {
    zeilen.push(['Summe netto', euro(sm.nettoCent), false]);
    if (kat === 'S') for (const g of sm.gruppen) {
      if (g.kategorie === 'S') zeilen.push([`zzgl. ${satzText(g.satz)} % USt. auf ${euro(g.basisCent)}`, euro(g.steuerCent), false]);
      else zeilen.push([`steuerfrei (0 %) auf ${euro(g.basisCent)}`, euro(0), false]);
    }
    else zeilen.push([kat === 'O' ? 'Umsatzsteuer (nicht steuerbar)' : 'Umsatzsteuer 0 %', euro(0), false]);
    zeilen.push(['Gesamtbetrag', euro(sm.bruttoCent), true]);
  }
  platz(k, zeilen.length * 15 + 20);
  k.y -= 4;
  const xs = LINKS + INHALT_B - 95 * MM;
  for (const [a, b, fett] of zeilen) {
    if (fett) {
      k.seite.drawLine({ start: { x: xs, y: k.y + 12 }, end: { x: LINKS + INHALT_B, y: k.y + 12 }, thickness: 0.8, color: AKZENT });
      k.y -= 3;
    }
    k.seite.drawText(a, { x: xs, y: k.y, size: fett ? 10.5 : 9.5, font: fett ? f : n, color: SCHWARZ });
    rechtsbuendig(k.seite, b, LINKS + INHALT_B - 4, k.y, fett ? f : n, fett ? 10.5 : 9.5);
    k.y -= 15;
  }
  k.y -= 14;

  // Hinweise
  const hinweise: string[] = [];
  if (klein) hinweise.push(KLEINUNTERNEHMER_HINWEIS);
  else if (fall.kategorie === 'S' && r.positionen.some((p) => !Number(p.ustSatz)) && r.befreiung?.trim()) {
    if (fall.hinweis) hinweise.push(fall.hinweis);
    hinweise.push(r.befreiung.trim());
  } else if (fall.hinweis) {
    hinweise.push(fall.hinweis);
    // § 14a Abs. 1 / Abs. 3 UStG: USt-IdNr. beider Seiten angeben
    if (kat === 'AE' || kat === 'K')
      hinweise.push(`USt-IdNr. Leistungsempfänger: ${k0.ustIdNr ?? '—'} · Unsere USt-IdNr.: ${firma.ustIdNr ?? '—'}`);
  }
  if (istAngebot) { /* Angebot: keine Zahlungshinweise */ }
  else if (r.art === 'storno') hinweise.push(`Diese Stornorechnung hebt die Rechnung ${r.bezug?.nummer ?? ''} vom ${r.bezug ? datumDe(r.bezug.datum) : ''} vollständig auf.`);
  else if (sm.bruttoCent > 0) {
    const zt = r.zahlungstext ?? '';
    if (zt.trim()) hinweise.push(fuelle(zt, tw));
  }
  if (r.bemerkung?.trim()) hinweise.push(fuelle(r.bemerkung, tw));
  const schluss = r.schlusstext ?? firma.fusstext ?? '';
  if (schluss.trim()) hinweise.push(fuelle(schluss, tw));
  for (const h of hinweise) {
    for (const z of umbrechen(h, n, 9.5, INHALT_B)) {
      platz(k, 13);
      k.seite.drawText(z, { x: LINKS, y: k.y, size: 9.5, font: n, color: SCHWARZ });
      k.y -= 13;
    }
    k.y -= 5;
  }

  // Seitenzahlen
  const gesamt = k.seiten.length;
  k.seiten.forEach((s, i) => rechtsbuendig(s, `Seite ${i + 1} von ${gesamt}`, A4.b - RECHTS, 8 * MM, n, 7, GRAU));

  return await doc.save({ useObjectStreams: false });
}

/** Einfacher Brief mit Briefpapier (z. B. Zahlungserinnerung / Mahnung) */
export interface Brief {
  titel: string;
  info: [string, string][];
  vorText: string;
  zeilen: [string, string][];
  summe: [string, string];
  nachText: string;
}

/** Fußzeile automatisch aus den Firmendaten (4 Spalten, Zeilen mit \n getrennt). */
export function standardFussSpalten(firma: Firma): string[] {
  const iban = firma.iban ? 'IBAN ' + firma.iban.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim() : '';
  return [
    [firma.name, firma.inhaber ? `Inh. ${firma.inhaber}` : '', firma.strasse, `${firma.plz} ${firma.ort}`],
    [firma.telefon ? `Tel. ${firma.telefon}` : '', firma.email, firma.web ?? ''],
    [firma.bank ?? '', iban, firma.bic ? `BIC ${firma.bic}` : ''],
    [firma.steuernummer ? `St.-Nr. ${firma.steuernummer}` : '', firma.ustIdNr ? `USt-IdNr. ${firma.ustIdNr}` : ''],
  ].map((sp) => sp.filter(Boolean).join('\n'));
}

/** Absenderzeile über dem Anschriftfeld */
export function standardAbsenderZeile(firma: Firma, eigeneBeachten = false): string {
  if (eigeneBeachten && firma.absenderZeile?.trim()) return firma.absenderZeile.trim();
  return [firma.name, firma.strasse, `${firma.plz} ${firma.ort}`.trim()].filter(Boolean).join(' · ');
}

/** Steht die Steuernummer bzw. USt-IdNr. irgendwo in der Fußzeile? (§ 14 Abs. 4 Nr. 2 UStG) */
export function fussHatSteuerangabe(firma: Firma): boolean {
  const eigene = (firma.fussSpalten ?? []).some((x) => x?.trim());
  if (!eigene) return true;
  const text = (firma.fussSpalten ?? []).join(' ').replace(/\s/g, '');
  const st = firma.steuernummer?.replace(/\s/g, '');
  const ust = firma.ustIdNr?.replace(/\s/g, '');
  return !!((st && text.includes(st)) || (ust && text.includes(ust)));
}
