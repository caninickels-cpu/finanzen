// Weiterleitung zum Daten-Repository auf GitHub (Code in api/gh.js)
import handler from '../../api/gh.js';
import { alsNetlify } from '../../api/_netlify.js';
export default alsNetlify(handler);
export const config = { path: '/api/gh' };
