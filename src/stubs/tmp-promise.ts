// Im Browser nicht benötigt (nur für LibreOffice-Tabellenkonvertierung der Bibliothek).
const nichtVerfuegbar = () => { throw new Error('tmp-promise ist im Browser nicht verfügbar'); };
export const file = nichtVerfuegbar;
export const dir = nichtVerfuegbar;
export const withFile = nichtVerfuegbar;
export const withDir = nichtVerfuegbar;
export default { file, dir, withFile, withDir };
