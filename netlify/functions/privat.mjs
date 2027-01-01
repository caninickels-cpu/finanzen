// Private Finanzbücher – jeder Login nur sein eigenes (Code in api/privat.js)
import handler from '../../api/privat.js';
import { alsNetlify } from '../../api/_netlify.js';
export default alsNetlify(handler);
export const config = { path: '/api/privat' };
