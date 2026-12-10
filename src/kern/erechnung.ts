/**
 * Erzeugt E-Rechnungen nach EN 16931:
 *   - XRechnung 3.0 (CII-Syntax, reines XML)
 *   - ZUGFeRD 2.x / Factur-X, Profil EN 16931 (PDF/A-3 mit eingebettetem XML)
 * Die eigentliche XML-/PDF-A-Erzeugung übernimmt die Bibliothek @e-invoice-eu/core.
 */
import { InvoiceService } from '@e-invoice-eu/core';
import type { Invoice } from '@e-invoice-eu/core';
import type { Firma, Kunde, Rechnung } from './typen';
import { steuerfallInfo } from './typen';
import { fuelle, standardText } from './texte';
import { betragXml, kategorieVon, mengeText, positionsKategorie, prozentSkaliert, prozentXml, satzVon, satzXml, summen, zeileBruttoCent, zeileNettoCent, zeileRabattCent } from './betraege';

export const KLEINUNTERNEHMER_HINWEIS = 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmerregelung).';

export type Format = 'xrechnung' | 'zugferd';

const FORMAT_NAME: Record<Format, string> = {
  xrechnung: 'XRECHNUNG-CII',
  zugferd: 'Factur-X-EN16931',
};

const SPEZIFIKATION: Record<Format, string> = {
  xrechnung: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
  zugferd: 'urn:cen.eu:en16931:2017',
};

function ohneLeere<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) {
    const v = o[k];
    if (v === undefined || v === null || v === '') delete o[k];
  }
  return o;
}

function adresse(x: { strasse: string; plz: string; ort: string; land: string; zusatz?: string }) {
  return ohneLeere({
    'cbc:StreetName': x.strasse,
    'cbc:AdditionalStreetName': x.zusatz,
    'cbc:CityName': x.ort,
    'cbc:PostalZone': x.plz,
    'cac:Country': { 'cbc:IdentificationCode': (x.land || 'DE').toUpperCase() },
  }) as any;
}

/** Erste Zeile wird Artikelname (BT-153), der Rest Beschreibung (BT-154). */
function nameUndBeschreibung(text: string): { name: string; beschreibung?: string } {
  const zeilen = text.trim().split(/\r?\n/);
  const name = zeilen[0].trim();
  const rest = zeilen.slice(1).join('\n').trim();
  return { name, beschreibung: rest || undefined };
}

/** Baut das Rechnungsobjekt im internen (UBL-ähnlichen) Format der Bibliothek. */
export function baueInvoice(r: Rechnung, firma: Firma, kunde: Kunde, format: Format): Invoice {
  if (!r.nummer) throw new Error('Rechnungsnummer fehlt – erst beim Ausstellen vergeben.');
  const klein = firma.kleinunternehmer;
  const s = summen(r, klein);
  const istStorno = r.art === 'storno';
  const kat = kategorieVon(r, klein);
  const fall = steuerfallInfo(r.steuerfall);
  const nichtSteuerbar = kat === 'O';
  const prozent = (satz: number) => (nichtSteuerbar ? undefined : satzXml(satz));
  /** Befreiungsgrund je Steuerkategorie (BT-120/121) */
  const befreiung = (k: string): Record<string, string | undefined> => {
    if (k === 'S' || k === 'Z') return {};
    if (klein) return { 'cbc:TaxExemptionReason': 'Kleinunternehmer gemäß § 19 UStG' };
    if (k === 'E' && fall.kategorie === 'S') return { 'cbc:TaxExemptionReason': r.befreiung?.trim() || 'Steuerfreie Leistung' };
    return { 'cbc:TaxExemptionReasonCode': fall.grundCode, 'cbc:TaxExemptionReason': fall.grund };
  };

  const notizen: string[] = [];
  if (klein) notizen.push(KLEINUNTERNEHMER_HINWEIS);
  else if (fall.hinweis) notizen.push(fall.hinweis);
  if (!klein && fall.kategorie === 'S' && r.befreiung?.trim() && r.positionen.some((p) => !Number(p.ustSatz))) notizen.push(r.befreiung.trim());
  if (istStorno && r.bezug) notizen.push(`Stornorechnung zu Rechnung ${r.bezug.nummer} vom ${r.bezug.datum}.`);
  if (r.bemerkung) notizen.push(r.bemerkung);

  const steuerSchemata: any[] = [];
  // Nicht steuerbar (O): keine USt-IdNr. von Verkäufer/Käufer (BR-O-02)
  if (firma.ustIdNr && !nichtSteuerbar) steuerSchemata.push({ 'cbc:CompanyID': firma.ustIdNr.replace(/\s/g, ''), 'cac:TaxScheme': { 'cbc:ID': 'VAT' } });
  if (firma.steuernummer) steuerSchemata.push({ 'cbc:CompanyID': firma.steuernummer, 'cac:TaxScheme': { 'cbc:ID': 'FC' } });

  const kaeuferEndpunkt = kunde.leitwegId
    ? { 'cbc:EndpointID': kunde.leitwegId, 'cbc:EndpointID@schemeID': '0204' }
    : { 'cbc:EndpointID': kunde.email, 'cbc:EndpointID@schemeID': 'EM' };

  const leistungVon = r.leistungVon;
  const leistungBis = r.leistungBis || r.leistungVon;

  const invoice: any = {
    'ubl:Invoice': ohneLeere({
      'cbc:CustomizationID': SPEZIFIKATION[format],
      'cbc:ProfileID': 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0',
      'cbc:ID': r.nummer,
      'cbc:IssueDate': r.datum,
      // Kein festes Fälligkeitsdatum: die Zahlungsbedingung steht im Text (BT-20)
      // 380 = Rechnung, 384 = Korrekturrechnung (Storno)
      'cbc:InvoiceTypeCode': istStorno ? '384' : '380',
      'cbc:Note': notizen.length ? notizen : undefined,
      'cbc:DocumentCurrencyCode': 'EUR',
      // BT-10 Käuferreferenz: Pflicht in der XRechnung (BR-DE-15)
      'cbc:BuyerReference': kunde.leitwegId || r.ihreReferenz || kunde.kundennummer || r.nummer,
      'cac:InvoicePeriod': leistungVon && leistungBis !== leistungVon
        ? { 'cbc:StartDate': leistungVon, 'cbc:EndDate': leistungBis }
        : undefined,
      'cac:BillingReference': istStorno && r.bezug
        ? [{ 'cac:InvoiceDocumentReference': { 'cbc:ID': r.bezug.nummer, 'cbc:IssueDate': r.bezug.datum } }]
        : undefined,
      'cac:AccountingSupplierParty': {
        'cac:Party': ohneLeere({
          'cbc:EndpointID': firma.email,
          'cbc:EndpointID@schemeID': 'EM',
          // BT-29: Ohne USt-IdNr. (z. B. Kleinunternehmer) braucht der Verkäufer eine Kennung (BR-CO-26)
          'cac:PartyIdentification': (!firma.ustIdNr || nichtSteuerbar) && (firma.steuernummer || firma.ustIdNr)
            ? [{ 'cbc:ID': firma.steuernummer || firma.ustIdNr!.replace(/\s/g, '') }]
            : undefined,
          'cac:PostalAddress': adresse(firma),
          'cac:PartyTaxScheme': steuerSchemata,
          'cac:PartyLegalEntity': { 'cbc:RegistrationName': firma.name },
          'cac:Contact': {
            'cbc:Name': firma.inhaber || firma.name,
            'cbc:Telephone': firma.telefon,
            'cbc:ElectronicMail': firma.email,
          },
        }),
      },
      'cac:AccountingCustomerParty': {
        'cac:Party': ohneLeere({
          ...kaeuferEndpunkt,
          'cac:PartyIdentification': kunde.kundennummer ? { 'cbc:ID': kunde.kundennummer } : undefined,
          'cac:PostalAddress': adresse(kunde),
          'cac:PartyTaxScheme': kunde.ustIdNr && !nichtSteuerbar
            ? { 'cbc:CompanyID': kunde.ustIdNr.replace(/\s/g, ''), 'cac:TaxScheme': { 'cbc:ID': 'VAT' } }
            : undefined,
          'cac:PartyLegalEntity': { 'cbc:RegistrationName': kunde.name },
        }),
      },
      // Leistungsdatum (BT-72), wenn kein Zeitraum angegeben ist
      // Innergemeinschaftliche Lieferung: Lieferland ist Pflicht (BR-IC-12)
      'cac:Delivery': (() => {
        const d: any = {};
        if (!(leistungVon && leistungBis !== leistungVon)) d['cbc:ActualDeliveryDate'] = leistungVon || r.datum;
        if (kat === 'K') d['cac:DeliveryLocation'] = { 'cac:Address': adresse(kunde) };
        return Object.keys(d).length ? d : undefined;
      })(),
      'cac:PaymentMeans': [
        ohneLeere({
          'cbc:PaymentMeansCode': '58', // SEPA-Überweisung
          'cbc:PaymentID': istStorno ? undefined : r.nummer,
          'cac:PayeeFinancialAccount': ohneLeere({
            'cbc:ID': firma.iban.replace(/\s/g, '').toUpperCase(),
            'cbc:Name': firma.name,
            'cac:FinancialInstitutionBranch': firma.bic ? { 'cbc:ID': firma.bic.replace(/\s/g, '') } : undefined,
          }),
        }),
      ],
      'cac:PaymentTerms': istStorno
        ? { 'cbc:Note': 'Der Betrag wird verrechnet bzw. erstattet.' }
        : { 'cbc:Note': zahlungsbedingungAusText(r, firma, kunde, s.bruttoCent) },
      // Gesamtrabatt: je Steuersatz ein Abschlag (BG-20)
      'cac:AllowanceCharge': s.rabattCent ? s.gruppen.filter((g) => g.rabattCent).map((g) => ohneLeere({
        'cbc:ChargeIndicator': 'false',
        'cbc:AllowanceChargeReasonCode': '95',
        'cbc:AllowanceChargeReason': r.rabatt?.text?.trim() || 'Rabatt',
        'cbc:MultiplierFactorNumeric': r.rabatt?.art === 'prozent' ? prozentXml(r.rabatt.wert) : undefined,
        'cbc:Amount': betragXml(g.rabattCent),
        'cbc:Amount@currencyID': 'EUR',
        'cbc:BaseAmount': r.rabatt?.art === 'prozent' ? betragXml(g.positionenCent) : undefined,
        'cbc:BaseAmount@currencyID': r.rabatt?.art === 'prozent' ? 'EUR' : undefined,
        'cac:TaxCategory': ohneLeere({ 'cbc:ID': g.kategorie, 'cbc:Percent': prozent(g.satz), 'cac:TaxScheme': { 'cbc:ID': 'VAT' } }),
      })) : undefined,
      'cac:TaxTotal': [
        {
          'cbc:TaxAmount': betragXml(s.ustCent),
          'cbc:TaxAmount@currencyID': 'EUR',
          'cac:TaxSubtotal': s.gruppen.map((g) => ({
            'cbc:TaxableAmount': betragXml(g.basisCent),
            'cbc:TaxableAmount@currencyID': 'EUR',
            'cbc:TaxAmount': betragXml(g.steuerCent),
            'cbc:TaxAmount@currencyID': 'EUR',
            'cac:TaxCategory': ohneLeere({
              'cbc:ID': g.kategorie,
              // BT-119 ist in der XRechnung immer Pflicht (BR-DE-14), bei "O" also 0
              'cbc:Percent': satzXml(g.satz),
              ...befreiung(g.kategorie),
              'cac:TaxScheme': { 'cbc:ID': 'VAT' },
            }),
          })),
        },
      ],
      'cac:LegalMonetaryTotal': {
        'cbc:LineExtensionAmount': betragXml(s.positionenCent),
        'cbc:LineExtensionAmount@currencyID': 'EUR',
        ...(s.rabattCent ? { 'cbc:AllowanceTotalAmount': betragXml(s.rabattCent), 'cbc:AllowanceTotalAmount@currencyID': 'EUR' } : {}),
        'cbc:TaxExclusiveAmount': betragXml(s.nettoCent),
        'cbc:TaxExclusiveAmount@currencyID': 'EUR',
        'cbc:TaxInclusiveAmount': betragXml(s.bruttoCent),
        'cbc:TaxInclusiveAmount@currencyID': 'EUR',
        'cbc:PayableAmount': betragXml(s.bruttoCent),
        'cbc:PayableAmount@currencyID': 'EUR',
      },
      'cac:InvoiceLine': r.positionen.map((p, i) => {
        const nb = nameUndBeschreibung(p.beschreibung);
        return {
          'cbc:ID': String(i + 1),
          'cbc:InvoicedQuantity': mengeText(p.menge),
          'cbc:InvoicedQuantity@unitCode': p.einheit || 'C62',
          'cbc:LineExtensionAmount': betragXml(zeileNettoCent(p)),
          'cbc:LineExtensionAmount@currencyID': 'EUR',
          ...(prozentSkaliert(p.rabattProzent) ? {
            'cac:AllowanceCharge': [{
              'cbc:ChargeIndicator': 'false',
              'cbc:AllowanceChargeReasonCode': '95',
              'cbc:AllowanceChargeReason': 'Rabatt',
              'cbc:MultiplierFactorNumeric': prozentXml(p.rabattProzent),
              'cbc:Amount': betragXml(zeileRabattCent(p)),
              'cbc:Amount@currencyID': 'EUR',
              'cbc:BaseAmount': betragXml(zeileBruttoCent(p)),
              'cbc:BaseAmount@currencyID': 'EUR',
            }],
          } : {}),
          'cac:Item': ohneLeere({
            'cbc:Description': nb.beschreibung,
            'cbc:Name': nb.name,
            'cac:ClassifiedTaxCategory': ohneLeere({
              'cbc:ID': positionsKategorie(p, r, klein),
              'cbc:Percent': prozent(satzVon(p, positionsKategorie(p, r, klein))),
              'cac:TaxScheme': { 'cbc:ID': 'VAT' },
            }),
          }),
          'cac:Price': {
            'cbc:PriceAmount': betragXml(p.einzelpreisCent),
            'cbc:PriceAmount@currencyID': 'EUR',
          },
        };
      }),
    }),
  };
  return invoice as Invoice;
}

export function datumDe(iso: string): string {
  const [j, m, t] = iso.slice(0, 10).split('-');
  return `${t}.${m}.${j}`;
}

const stillerLogger = { log() {}, warn() {}, error: console.error.bind(console) };

/** XRechnung (XML) erzeugen. */
export async function erzeugeXRechnung(r: Rechnung, firma: Firma, kunde: Kunde): Promise<string> {
  const svc = new InvoiceService(stillerLogger as any);
  const out = await svc.generate(baueInvoice(r, firma, kunde, 'xrechnung'), { format: FORMAT_NAME.xrechnung, lang: 'de-de' });
  return typeof out === 'string' ? out : new TextDecoder().decode(out as Uint8Array);
}

/** ZUGFeRD: aus dem sichtbaren PDF ein PDF/A-3 mit eingebettetem XML machen. */
export async function erzeugeZugferd(r: Rechnung, firma: Firma, kunde: Kunde, sichtPdf: Uint8Array): Promise<Uint8Array> {
  const svc = new InvoiceService(stillerLogger as any);
  const out = await svc.generate(baueInvoice(r, firma, kunde, 'zugferd'), {
    format: FORMAT_NAME.zugferd,
    lang: 'de-de',
    pdf: { buffer: sichtPdf, filename: `${r.nummer}.pdf`, mimetype: 'application/pdf' },
  } as any);
  return out as Uint8Array;
}

/** Zahlungsbedingung für die E-Rechnung (BT-20) aus den selbst geschriebenen Texten ableiten. */
export function zahlungsbedingungAusText(r: Rechnung, firma: Firma, kunde: Kunde, bruttoCent: number): string {
  const texte = [r.zahlungstext, r.schlusstext ?? standardText(firma, 'schluss'), r.einleitung].filter(Boolean) as string[];
  for (const t of texte) {
    const absatz = fuelle(t, { r, firma, kunde, bruttoCent }).split(/\n\s*\n|\n/).find((z) => /zahl|überweis|fällig|erhalten|begleich/i.test(z));
    if (absatz) return absatz.trim().slice(0, 500);
  }
  return 'Zahlbar ohne Abzug.';
}
