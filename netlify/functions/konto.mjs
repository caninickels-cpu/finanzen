// Anmeldung, Registrierung, Benutzerverwaltung (Code in api/konto.js)
import handler from '../../api/konto.js';
import { alsNetlify } from '../../api/_netlify.js';
export default alsNetlify(handler);
export const config = { path: '/api/konto' };
