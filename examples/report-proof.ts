// Tell NAG a task was done (e.g. from a Home Assistant automation, a script, a website button).
import { NagClient } from '../src/index.js';

const nag = new NagClient({ baseUrl: process.env.NAG_URL ?? 'http://localhost:8787', token: process.env.NAG_TOKEN });
const [item] = await nag.items.list();
const r = await nag.proof.report({ item_id: item.id, source: 'home-assistant', note: 'door sensor: bathroom opened' });
console.log('resolved nag sessions:', r.resolved_sessions);
