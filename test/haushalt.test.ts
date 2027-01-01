import { proMonat } from '../src/kern/haushalt';
let fehler = 0;
const pruef = (ok: boolean, t: string) => { console.log(`${ok ? '✓' : '✗'} ${t}`); if (!ok) fehler++; };
pruef(proMonat({ id: '', name: 'Kfz', betragCent: 60000, intervall: 'jaehrlich', gruppe: 'versicherung' }) === 5000, 'Jahresbeitrag 600 € → 50 €/Monat');
pruef(proMonat({ id: '', name: 'GEZ', betragCent: 5508, intervall: 'vierteljaehrlich', gruppe: 'vertraege' }) === 1836, 'Quartal 55,08 € → 18,36 €/Monat');
process.exit(fehler ? 1 : 0);
