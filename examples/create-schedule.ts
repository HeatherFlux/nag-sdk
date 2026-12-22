import { NagClient } from '../src/index.js';

const nag = new NagClient({ baseUrl: process.env.NAG_URL ?? 'http://localhost:8787', token: process.env.NAG_TOKEN });
const item = await nag.items.create({ name: 'Blood pressure pills', kind: 'pills' });
const schedule = await nag.schedules.create({
  item_id: item.id, name: 'Morning dose', times: ['08:00'], timezone: 'Europe/London',
  min_weight_decrease_g: 0.3,                     // must come back lighter
  escalation: { initial_interval_s: 300, factor: 0.6, min_interval_s: 45 },
});
console.log('next due', schedule.next_due_at);
