// Unveränderbares Archiv: Status, Abgleich auf Knopfdruck, Einrichtung (Code in api/archiv.js)
import handler from '../../api/archiv.js';
import { alsNetlify } from '../../api/_netlify.js';
export default alsNetlify(handler);
export const config = { path: '/api/archiv' };
