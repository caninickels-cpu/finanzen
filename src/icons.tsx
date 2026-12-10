/** Schlichte Linien-Icons (im Stil von SF Symbols). */
const P = {
  start: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  rechnung: 'M6 2.5h9l4 4V21a.5.5 0 0 1-.5.5h-12A.5.5 0 0 1 6 21zM14.5 2.5V7H19M9 11h7M9 14.5h7M9 18h4',
  kunden: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.5 3.5 5.2',
  eingang: 'M3 13.5h5l1.5 2.5h5l1.5-2.5h5M5 5h14l2 8.5V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5.5zM12 3v8M9 8l3 3 3-3',
  archiv: 'M3 4.5h18v4H3zM4.5 8.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V8.5M10 12.5h4',
  firma: 'M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M2.5 21h19M7.5 8h3M7.5 12h3M7.5 16h3M17 13h0M17 17h0',
  plus: 'M12 5v14M5 12h14',
  bank: 'M3 9.5 12 4l9 5.5M4.5 10v8M9 10v8M15 10v8M19.5 10v8M3 20.5h18',
  mail: 'M3.5 6h17a.5.5 0 0 1 .5.5v11a.5.5 0 0 1-.5.5h-17a.5.5 0 0 1-.5-.5v-11a.5.5 0 0 1 .5-.5zM3.5 6.5 12 13l8.5-6.5',
  suche: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  pfeil: 'M9 6l6 6-6 6',
  zurueck: 'M15 6l-6 6 6 6',
  abmelden: 'M15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3M10 16l4-4-4-4M14 12H4',
};

export type IconName = keyof typeof P;

export function Icon({ n, groesse = 20 }: { n: IconName; groesse?: number }) {
  return (
    <svg width={groesse} height={groesse} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={P[n]} />
    </svg>
  );
}
