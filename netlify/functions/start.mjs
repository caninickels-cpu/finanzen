// App-Start in einer Anfrage (Code in api/start.js)
import handler from '../../api/start.js';
import { alsNetlify } from '../../api/_netlify.js';
export default alsNetlify(handler);
export const config = { path: '/api/start' };
