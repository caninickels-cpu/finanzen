/** Absender für den E-Mail-Versand: die E-Mail-Adresse, mit der man angemeldet ist. */
import { MAIL_VORLAGEN, STANDARD_BETREFF, STANDARD_TEXT, type MailAnbieter, type MailEinstellung } from './typen';

const BEKANNT: { domains: string[]; anbieter: MailAnbieter; host?: string; port?: number }[] = [
  { domains: ['gmail.com', 'googlemail.com'], anbieter: 'gmail' },
  { domains: ['gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch'], anbieter: 'gmx' },
  { domains: ['icloud.com', 'me.com', 'mac.com'], anbieter: 'icloud' },
  { domains: ['web.de'], anbieter: 'andere', host: 'smtp.web.de', port: 587 },
  { domains: ['t-online.de'], anbieter: 'andere', host: 'securesmtp.t-online.de', port: 465 },
  { domains: ['posteo.de', 'posteo.net'], anbieter: 'andere', host: 'posteo.de', port: 465 },
  { domains: ['mailbox.org'], anbieter: 'andere', host: 'smtp.mailbox.org', port: 465 },
];

/** Name des GitHub-Secrets für eine Adresse: MAIL_PASSWORT_<KENNUNG> */
export const kennungAus = (email: string) => email.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_');

/**
 * Postfach für den Versand bestimmen. Ist man mit E-Mail angemeldet, wird diese Adresse Absender.
 * Stimmt sie mit dem in der Firma eingerichteten Postfach überein, gelten dessen Einstellungen.
 */
export function versandPostfach(firmaMail: MailEinstellung | undefined, loginEmail: string | undefined): (MailEinstellung & { vomLogin: boolean }) | undefined {
  const email = loginEmail?.trim().toLowerCase();
  if (!email || !email.includes('@')) return firmaMail ? { ...firmaMail, vomLogin: false } : undefined;
  if (firmaMail && firmaMail.adresse.trim().toLowerCase() === email) return { ...firmaMail, vomLogin: true };
  const domain = email.split('@')[1];
  const b = BEKANNT.find((x) => x.domains.includes(domain));
  const vorlage = b ? MAIL_VORLAGEN[b.anbieter] : undefined;
  return {
    anbieter: b?.anbieter ?? 'andere',
    adresse: email,
    host: b?.host ?? vorlage?.host ?? '',
    port: b?.port ?? vorlage?.port ?? 587,
    kennung: kennungAus(email),
    kopieAnMich: firmaMail?.kopieAnMich ?? true,
    betreff: firmaMail?.betreff || STANDARD_BETREFF,
    text: firmaMail?.text || STANDARD_TEXT,
    vomLogin: true,
  };
}

export const LOGIN_EMAIL = 'finanzen.email';
export const loginEmail = () => { try { return localStorage.getItem(LOGIN_EMAIL) ?? undefined; } catch { return undefined; } };
