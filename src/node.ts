import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { NagEvent, NagNotification } from './types.js';

/** Verify the `X-Nag-Signature` header on a webhook delivery (channel notification or event subscription). */
export function verifySignature(secret: string, rawBody: string, header: string | undefined | null): boolean {
  if (!header) return false;
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex'));
  const got = Buffer.from(header);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export interface ServeOptions { port: number; host?: string; path?: string; secret?: string }

function serve(o: ServeOptions, onBody: (body: any) => Promise<void>): Promise<Server> {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (req.method !== 'POST' || (o.path && req.url !== o.path)) { res.writeHead(404).end(); return; }
      if (o.secret && !verifySignature(o.secret, raw, req.headers['x-nag-signature'] as string | undefined)) { res.writeHead(401).end(); return; }
      try { await onBody(JSON.parse(raw)); res.writeHead(200).end('ok'); }
      catch (e) { res.writeHead(500).end(String(e)); }
    });
  });
  return new Promise((resolve) => server.listen(o.port, o.host ?? '0.0.0.0', () => resolve(server)));
}

/**
 * Run a tiny HTTP receiver for a custom notification channel (SMS bridge, Discord, a buzzer…).
 * Pair it with `client.channels.registerWebhook({ name, url, secret })`.
 * Throwing from the handler makes NAG record the delivery as failed.
 */
export const serveChannel = (o: ServeOptions, handler: (n: NagNotification) => Promise<void> | void) =>
  serve(o, async (b) => { await handler(b.notification as NagNotification); });

/** Same idea for event-subscription deliveries (`client.subscriptions.create`). */
export const serveEvents = (o: ServeOptions, handler: (e: NagEvent) => Promise<void> | void) =>
  serve(o, async (b) => { await handler(b as NagEvent); });
