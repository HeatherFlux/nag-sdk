// Bring-your-own delivery (e.g. your own SMS provider). NAG POSTs each notification here.
import { NagClient } from '../src/index.js';
import { serveChannel } from '../src/node.js';

const secret = process.env.CHANNEL_SECRET ?? 'change-me-please';
const nag = new NagClient({ baseUrl: process.env.NAG_URL ?? 'http://localhost:8787', token: process.env.NAG_TOKEN });

await serveChannel({ port: 9000, secret }, async (n) => {
  console.log(`[${n.level}] ${n.title}: ${n.message}`);
  // if (n.level >= 3) await myProvider.sendSms('+1…', n.message);
});
const ch = await nag.channels.registerWebhook({ name: 'my sms bridge', url: 'http://localhost:9000/', secret });
console.log('registered channel', ch.id, '- test it with nag.channels.test(id)');
