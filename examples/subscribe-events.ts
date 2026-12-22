import { NagClient } from '../src/index.js';

const nag = new NagClient({ baseUrl: process.env.NAG_URL ?? 'http://localhost:8787', token: process.env.NAG_TOKEN });
const stop = nag.events.subscribe((e) => console.log(e.type, e.data), { types: ['nag.started', 'nag.escalated', 'nag.resolved'] });
process.on('SIGINT', () => { stop(); process.exit(0); });
