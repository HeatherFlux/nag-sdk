import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { NagApiError, NagClient, parseSse } from '../src/index.js';
import { serveChannel, verifySignature } from '../src/node.js';

function mock(handler: (url: string, init: any) => { status?: number; body?: unknown }) {
  const calls: { url: string; init: any }[] = [];
  const fetch = (async (url: string, init: any) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  }) as any;
  return { calls, client: new NagClient({ baseUrl: 'http://x/', token: 'tok', fetch }) };
}

describe('NagClient', () => {
  it('reports proof with auth header and default source', async () => {
    const { client, calls } = mock(() => ({ status: 201, body: { event: { id: 'e' }, resolved_sessions: ['nag_1'] } }));
    const r = await client.proof.report({ item_id: 'item_1' });
    expect(r.resolved_sessions).toEqual(['nag_1']);
    expect(calls[0].url).toBe('http://x/v1/proof');
    expect(calls[0].init.headers.authorization).toBe('Bearer tok');
    expect(JSON.parse(calls[0].init.body)).toEqual({ source: 'sdk', item_id: 'item_1' });
  });
  it('unwraps lists, builds query strings, handles 204', async () => {
    const { client, calls } = mock((url) => (url.includes('nag-sessions') ? { body: { data: [{ id: 'n' }] } } : { status: 204 }));
    expect(await client.nagSessions.list({ status: 'open' })).toEqual([{ id: 'n' }]);
    expect(calls[0].url).toBe('http://x/v1/nag-sessions?status=open');
    expect(await client.schedules.delete('sch_1')).toBeUndefined();
  });
  it('throws NagApiError with the server code', async () => {
    const { client } = mock(() => ({ status: 400, body: { error: { code: 'validation_error', message: 'bad' } } }));
    await expect(client.items.create({ name: '' })).rejects.toMatchObject({ status: 400, code: 'validation_error' });
    await expect(client.items.create({ name: '' })).rejects.toBeInstanceOf(NagApiError);
  });
  it('registers a webhook channel', async () => {
    const { client, calls } = mock(() => ({ status: 201, body: { id: 'chn_1' } }));
    await client.channels.registerWebhook({ name: 'sms', url: 'http://bridge/hook', secret: 'supersecret' });
    expect(JSON.parse(calls[0].init.body)).toMatchObject({ type: 'webhook', config: { url: 'http://bridge/hook' } });
  });
});

describe('SSE', () => {
  it('parses events split across chunks', async () => {
    const ev = JSON.stringify({ id: 'evt_1', type: 'nag.started', created_at: 'x', account_id: 'a', data: {} });
    const text = `: connected\n\nevent: nag.started\ndata: ${ev}\n\n`;
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes.slice(0, 20)); c.enqueue(bytes.slice(20)); c.close(); } });
    const got = [];
    for await (const e of parseSse(body)) got.push(e);
    expect(got.map((e) => e.id)).toEqual(['evt_1']);
  });
});

describe('webhook helpers', () => {
  it('verifies signatures', () => {
    const body = '{"a":1}';
    const sig = 'sha256=' + createHmac('sha256', 'secret123').update(body).digest('hex');
    expect(verifySignature('secret123', body, sig)).toBe(true);
    expect(verifySignature('secret123', body, 'sha256=00')).toBe(false);
    expect(verifySignature('secret123', body, undefined)).toBe(false);
  });
  it('serveChannel hands notifications to the handler and rejects bad signatures', async () => {
    const got: any[] = [];
    const server = await serveChannel({ port: 0, host: '127.0.0.1', secret: 'secret123' }, (n) => { got.push(n); });
    const port = (server.address() as any).port;
    const body = JSON.stringify({ type: 'nag.notification', notification: { title: 'hi' } });
    const sig = 'sha256=' + createHmac('sha256', 'secret123').update(body).digest('hex');
    expect((await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body })).status).toBe(401);
    expect((await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body, headers: { 'x-nag-signature': sig } })).status).toBe(200);
    expect(got).toEqual([{ title: 'hi' }]);
    server.close();
  });
});
