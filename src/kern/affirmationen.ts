/** Kleine Sätze für einen guten Start – jeden Tag ein anderer. */
export const AFFIRMATIONEN = [
  'Wir haben unser Zuhause – und wir pflegen es gemeinsam.',
  'Jeder Euro, den wir bewusst ausgeben, ist eine Entscheidung für uns.',
  'Wir dürfen stolz sein auf das, was wir schon aufgebaut haben.',
  'Ordnung in den Zahlen schafft Ruhe im Kopf.',
  'Gemeinsam sind wir stärker als jede Rechnung.',
  'Unsere Arbeit hat Wert – und sie wird gut bezahlt.',
  'Wir haben genug, und wir schaffen mehr.',
  'Kleine Schritte jeden Tag bringen uns weit.',
  'Wir vertrauen einander – auch beim Geld.',
  'Heute ist ein guter Tag, um etwas zu erledigen.',
  'Unser Zuhause ist ein Ort, an dem wir auftanken.',
  'Wir kümmern uns gut um das, was uns wichtig ist.',
  'Klarheit über unsere Finanzen gibt uns Freiheit.',
  'Wir dürfen uns auch mal etwas gönnen.',
  'Was wir säen, das ernten wir – mit Geduld.',
  'Wir sind ein gutes Team.',
  'Jede bezahlte Rechnung ist ein kleiner Erfolg.',
  'Unsere Kunden schätzen, was wir leisten.',
  'Wir lassen Sorgen los und konzentrieren uns aufs Machbare.',
  'Wir wachsen – als Paar und als Unternehmer.',
  'Dankbarkeit für das, was da ist, macht den Tag leichter.',
  'Wir planen klug und leben entspannt.',
  'Unser Fleiß zahlt sich aus.',
  'Wir dürfen erfolgreich und glücklich zugleich sein.',
  'Alles, was wir brauchen, finden wir gemeinsam.',
  'Ein aufgeräumtes Konto ist wie ein aufgeräumtes Zimmer: Man atmet auf.',
  'Wir feiern auch die kleinen Fortschritte.',
  'Geld ist ein Werkzeug – und wir gehen gut damit um.',
  'Wir haben die Dinge im Griff.',
  'Heute bauen wir weiter an unserer Zukunft.',
  'Wir sind dankbar für unser Zuhause und füreinander.',
];

/** Gleicher Satz für den ganzen Tag, am nächsten Tag ein neuer. */
export function affirmationDesTages(datum = new Date(), versatz = 0): string {
  const tag = Math.floor(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()) / 86400000);
  const n = AFFIRMATIONEN.length;
  return AFFIRMATIONEN[(((tag + versatz) % n) + n) % n];
}
