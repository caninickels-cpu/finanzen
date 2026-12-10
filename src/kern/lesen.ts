/** Eingehende E-Rechnungen (XRechnung UBL/CII, ZUGFeRD-PDF) lesbar machen. */
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, PDFString, PDFHexString, decodePDFRawStream } from '@cantoo/pdf-lib';

export interface Partei {
  name: string;
  anschrift: string[];
  ustIdNr?: string;
  steuernummer?: string;
  email?: string;
  telefon?: string;
}

export interface GeleseneRechnung {
  syntax: 'CII' | 'UBL';
  spezifikation: string;
  typ: string;
  nummer: string;
  datum: string;
  faellig?: string;
  leistung?: string;
  waehrung: string;
  verkaeufer: Partei;
  kaeufer: Partei;
  kaeuferReferenz?: string;
  positionen: { name: string; beschreibung?: string; menge: string; einheit: string; preis: string; netto: string; ust?: string }[];
  steuern: { kategorie: string; satz: string; basis: string; betrag: string; grund?: string }[];
  netto: string;
  steuer: string;
  brutto: string;
  zahlbar: string;
  iban?: string;
  bic?: string;
  verwendungszweck?: string;
  zahlungsbedingungen?: string;
  notizen: string[];
}

const TYPEN: Record<string, string> = {
  '380': 'Rechnung', '381': 'Gutschrift', '384': 'Korrekturrechnung', '389': 'Selbstfakturierte Rechnung',
  '326': 'Teilrechnung', '875': 'Teilschlussrechnung', '876': 'Abschlagsrechnung', '877': 'Schlussrechnung',
};

/** Hilfsfunktionen für Namespace-unabhängige Suche über lokale Namen. */
function kinder(el: Element | Document, name: string): Element[] {
  const out: Element[] = [];
  const liste = 'children' in el ? el.children : [];
  for (const c of Array.from(liste as HTMLCollection)) if (c.localName === name) out.push(c);
  return out;
}
function pfad(el: Element | Document | undefined, ...namen: string[]): Element | undefined {
  let akt: Element | Document | undefined = el;
  for (const n of namen) {
    if (!akt) return undefined;
    akt = kinder(akt, n)[0];
  }
  return akt as Element | undefined;
}
function alle(el: Element | undefined, ...namen: string[]): Element[] {
  if (!el) return [];
  const letzter = namen[namen.length - 1];
  const eltern = namen.length > 1 ? pfad(el, ...namen.slice(0, -1)) : el;
  return eltern ? kinder(eltern, letzter) : [];
}
const t = (el?: Element) => el?.textContent?.trim() ?? '';

function ciiDatum(el?: Element): string {
  const s = t(el);
  return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s;
}

function liesCii(doc: Document): GeleseneRechnung {
  const wurzel = doc.documentElement;
  const kopf = pfad(wurzel, 'ExchangedDocument');
  const tx = pfad(wurzel, 'SupplyChainTradeTransaction');
  const vereinb = pfad(tx, 'ApplicableHeaderTradeAgreement');
  const lief = pfad(tx, 'ApplicableHeaderTradeDelivery');
  const abr = pfad(tx, 'ApplicableHeaderTradeSettlement');
  const partei = (p?: Element): Partei => {
    const adr = pfad(p, 'PostalTradeAddress');
    const steuern = alle(p, 'SpecifiedTaxRegistration').map((r) => ({ id: t(pfad(r, 'ID')), schema: pfad(r, 'ID')?.getAttribute('schemeID') }));
    return {
      name: t(pfad(p, 'Name')),
      anschrift: [t(pfad(adr, 'LineOne')), t(pfad(adr, 'LineTwo')), `${t(pfad(adr, 'PostcodeCode'))} ${t(pfad(adr, 'CityName'))}`.trim(), t(pfad(adr, 'CountryID'))].filter(Boolean),
      ustIdNr: steuern.find((s) => s.schema === 'VA')?.id,
      steuernummer: steuern.find((s) => s.schema === 'FC')?.id,
      email: t(pfad(p, 'DefinedTradeContact', 'EmailURIUniversalCommunication', 'URIID')) || t(pfad(p, 'URIUniversalCommunication', 'URIID')) || undefined,
      telefon: t(pfad(p, 'DefinedTradeContact', 'TelephoneUniversalCommunication', 'CompleteNumber')) || undefined,
    };
  };
  const summe = pfad(abr, 'SpecifiedTradeSettlementHeaderMonetarySummation');
  const zahl = pfad(abr, 'SpecifiedTradeSettlementPaymentMeans');
  const typ = t(pfad(kopf, 'TypeCode'));
  const von = ciiDatum(pfad(abr, 'BillingSpecifiedPeriod', 'StartDateTime', 'DateTimeString'));
  const bis = ciiDatum(pfad(abr, 'BillingSpecifiedPeriod', 'EndDateTime', 'DateTimeString'));
  const lieferdatum = ciiDatum(pfad(lief, 'ActualDeliverySupplyChainEvent', 'OccurrenceDateTime', 'DateTimeString'));
  return {
    syntax: 'CII',
    spezifikation: t(pfad(wurzel, 'ExchangedDocumentContext', 'GuidelineSpecifiedDocumentContextParameter', 'ID')),
    typ: `${TYPEN[typ] ?? 'Dokument'} (${typ})`,
    nummer: t(pfad(kopf, 'ID')),
    datum: ciiDatum(pfad(kopf, 'IssueDateTime', 'DateTimeString')),
    faellig: ciiDatum(pfad(abr, 'SpecifiedTradePaymentTerms', 'DueDateDateTime', 'DateTimeString')) || undefined,
    leistung: von ? `${von} – ${bis}` : lieferdatum || undefined,
    waehrung: t(pfad(abr, 'InvoiceCurrencyCode')),
    verkaeufer: partei(pfad(vereinb, 'SellerTradeParty')),
    kaeufer: partei(pfad(vereinb, 'BuyerTradeParty')),
    kaeuferReferenz: t(pfad(vereinb, 'BuyerReference')) || undefined,
    positionen: alle(tx, 'IncludedSupplyChainTradeLineItem').map((z) => {
      const menge = pfad(z, 'SpecifiedLineTradeDelivery', 'BilledQuantity');
      return {
        name: t(pfad(z, 'SpecifiedTradeProduct', 'Name')),
        beschreibung: t(pfad(z, 'SpecifiedTradeProduct', 'Description')) || undefined,
        menge: t(menge),
        einheit: menge?.getAttribute('unitCode') ?? '',
        preis: t(pfad(z, 'SpecifiedLineTradeAgreement', 'NetPriceProductTradePrice', 'ChargeAmount')),
        netto: t(pfad(z, 'SpecifiedLineTradeSettlement', 'SpecifiedTradeSettlementLineMonetarySummation', 'LineTotalAmount')),
        ust: t(pfad(z, 'SpecifiedLineTradeSettlement', 'ApplicableTradeTax', 'RateApplicablePercent')) || undefined,
      };
    }),
    steuern: alle(abr, 'ApplicableTradeTax').map((s) => ({
      kategorie: t(pfad(s, 'CategoryCode')),
      satz: t(pfad(s, 'RateApplicablePercent')),
      basis: t(pfad(s, 'BasisAmount')),
      betrag: t(pfad(s, 'CalculatedAmount')),
      grund: t(pfad(s, 'ExemptionReason')) || undefined,
    })),
    netto: t(pfad(summe, 'TaxBasisTotalAmount')),
    steuer: t(pfad(summe, 'TaxTotalAmount')),
    brutto: t(pfad(summe, 'GrandTotalAmount')),
    zahlbar: t(pfad(summe, 'DuePayableAmount')),
    iban: t(pfad(zahl, 'PayeePartyCreditorFinancialAccount', 'IBANID')) || undefined,
    bic: t(pfad(zahl, 'PayeeSpecifiedCreditorFinancialInstitution', 'BICID')) || undefined,
    verwendungszweck: t(pfad(abr, 'PaymentReference')) || undefined,
    zahlungsbedingungen: t(pfad(abr, 'SpecifiedTradePaymentTerms', 'Description')) || undefined,
    notizen: alle(kopf, 'IncludedNote').map((n) => t(pfad(n, 'Content'))).filter(Boolean),
  };
}

function liesUbl(doc: Document): GeleseneRechnung {
  const w = doc.documentElement;
  const gutschrift = w.localName === 'CreditNote';
  const partei = (p?: Element): Partei => {
    const adr = pfad(p, 'PostalAddress');
    const steuern = alle(p, 'PartyTaxScheme').map((s) => ({ id: t(pfad(s, 'CompanyID')), schema: t(pfad(s, 'TaxScheme', 'ID')) }));
    return {
      name: t(pfad(p, 'PartyLegalEntity', 'RegistrationName')) || t(pfad(p, 'PartyName', 'Name')),
      anschrift: [t(pfad(adr, 'StreetName')), t(pfad(adr, 'AdditionalStreetName')), `${t(pfad(adr, 'PostalZone'))} ${t(pfad(adr, 'CityName'))}`.trim(), t(pfad(adr, 'Country', 'IdentificationCode'))].filter(Boolean),
      ustIdNr: steuern.find((s) => s.schema === 'VAT')?.id,
      steuernummer: steuern.find((s) => s.schema !== 'VAT')?.id,
      email: t(pfad(p, 'Contact', 'ElectronicMail')) || undefined,
      telefon: t(pfad(p, 'Contact', 'Telephone')) || undefined,
    };
  };
  const summe = pfad(w, 'LegalMonetaryTotal');
  const zahl = pfad(w, 'PaymentMeans');
  const steuer = pfad(w, 'TaxTotal');
  const typ = t(pfad(w, gutschrift ? 'CreditNoteTypeCode' : 'InvoiceTypeCode'));
  const von = t(pfad(w, 'InvoicePeriod', 'StartDate'));
  return {
    syntax: 'UBL',
    spezifikation: t(pfad(w, 'CustomizationID')),
    typ: `${TYPEN[typ] ?? 'Dokument'} (${typ})`,
    nummer: t(pfad(w, 'ID')),
    datum: t(pfad(w, 'IssueDate')),
    faellig: t(pfad(w, 'DueDate')) || undefined,
    leistung: von ? `${von} – ${t(pfad(w, 'InvoicePeriod', 'EndDate'))}` : t(pfad(w, 'Delivery', 'ActualDeliveryDate')) || undefined,
    waehrung: t(pfad(w, 'DocumentCurrencyCode')),
    verkaeufer: partei(pfad(w, 'AccountingSupplierParty', 'Party')),
    kaeufer: partei(pfad(w, 'AccountingCustomerParty', 'Party')),
    kaeuferReferenz: t(pfad(w, 'BuyerReference')) || undefined,
    positionen: kinder(w, gutschrift ? 'CreditNoteLine' : 'InvoiceLine').map((z) => {
      const menge = pfad(z, gutschrift ? 'CreditedQuantity' : 'InvoicedQuantity');
      return {
        name: t(pfad(z, 'Item', 'Name')),
        beschreibung: t(pfad(z, 'Item', 'Description')) || undefined,
        menge: t(menge),
        einheit: menge?.getAttribute('unitCode') ?? '',
        preis: t(pfad(z, 'Price', 'PriceAmount')),
        netto: t(pfad(z, 'LineExtensionAmount')),
        ust: t(pfad(z, 'Item', 'ClassifiedTaxCategory', 'Percent')) || undefined,
      };
    }),
    steuern: alle(steuer, 'TaxSubtotal').map((s) => ({
      kategorie: t(pfad(s, 'TaxCategory', 'ID')),
      satz: t(pfad(s, 'TaxCategory', 'Percent')),
      basis: t(pfad(s, 'TaxableAmount')),
      betrag: t(pfad(s, 'TaxAmount')),
      grund: t(pfad(s, 'TaxCategory', 'TaxExemptionReason')) || undefined,
    })),
    netto: t(pfad(summe, 'TaxExclusiveAmount')),
    steuer: t(pfad(steuer, 'TaxAmount')),
    brutto: t(pfad(summe, 'TaxInclusiveAmount')),
    zahlbar: t(pfad(summe, 'PayableAmount')),
    iban: t(pfad(zahl, 'PayeeFinancialAccount', 'ID')) || undefined,
    bic: t(pfad(zahl, 'PayeeFinancialAccount', 'FinancialInstitutionBranch', 'ID')) || undefined,
    verwendungszweck: t(pfad(zahl, 'PaymentID')) || undefined,
    zahlungsbedingungen: t(pfad(w, 'PaymentTerms', 'Note')) || undefined,
    notizen: kinder(w, 'Note').map(t).filter(Boolean),
  };
}

export function liesXml(xml: string): GeleseneRechnung {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Die Datei ist kein gültiges XML.');
  const n = doc.documentElement.localName;
  if (n === 'CrossIndustryInvoice') return liesCii(doc);
  if (n === 'Invoice' || n === 'CreditNote') return liesUbl(doc);
  throw new Error(`Unbekanntes Format (${n}). Erwartet wird XRechnung, ZUGFeRD oder Factur-X.`);
}

/** XML aus einem ZUGFeRD/Factur-X-PDF holen. */
export async function xmlAusPdf(bytes: Uint8Array): Promise<{ name: string; xml: string } | null> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const names = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const ef = names?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  const arr = ef?.lookupMaybe(PDFName.of('Names'), PDFArray);
  if (!arr) return null;
  for (let i = 0; i < arr.size(); i += 2) {
    const name = (arr.lookup(i) as PDFString | PDFHexString).decodeText();
    if (!/\.xml$/i.test(name)) continue;
    const spec = arr.lookup(i + 1, PDFDict);
    const stream = spec.lookup(PDFName.of('EF'), PDFDict).lookup(PDFName.of('F')) as PDFRawStream;
    return { name, xml: new TextDecoder().decode(decodePDFRawStream(stream).decode()) };
  }
  return null;
}
