import type * as T from './types.js';

export class NagApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); this.name = 'NagApiError'; }
}

export interface NagClientOptions {
  /** e.g. http://localhost:8787 */
  baseUrl: string;
  /** Account token or API key. */
  token?: string;
  /** Inject for tests / non-global fetch. */
  fetch?: typeof fetch;
}

type Q = Record<string, string | number | undefined>;

export class NagClient {
  private base: string;
  private f: typeof fetch;
  constructor(private opts: NagClientOptions) {
    this.base = opts.baseUrl.replace(/\/+$/, '');
    this.f = opts.fetch ?? ((...a) => fetch(...a));
  }

  /** Create an account on a server and return a client already signed in. */
  static async register(baseUrl: string, creds: T.Credentials, opts: Partial<NagClientOptions> = {}) {
    const r = await new NagClient({ baseUrl, ...opts }).request<{ account: T.Account; token: string }>('POST', '/v1/accounts', { body: creds });
    return { account: r.account, client: new NagClient({ baseUrl, ...opts, token: r.token }), token: r.token };
  }
  static async login(baseUrl: string, creds: T.Credentials, opts: Partial<NagClientOptions> = {}) {
    const r = await new NagClient({ baseUrl, ...opts }).request<{ token: string }>('POST', '/v1/auth/token', { body: creds });
    return new NagClient({ baseUrl, ...opts, token: r.token });
  }

  /** Low-level escape hatch for endpoints this SDK doesn't wrap yet. */
  async request<R>(method: string, path: string, o: { body?: unknown; query?: Q; signal?: AbortSignal } = {}): Promise<R> {
    const res = await this.raw(method, path, o);
    if (res.status === 204) return undefined as R;
    return (await res.json()) as R;
  }

  private async raw(method: string, path: string, o: { body?: unknown; query?: Q; signal?: AbortSignal; headers?: Record<string, string> } = {}) {
    const qs = o.query ? Object.entries(o.query).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&') : '';
    const headers: Record<string, string> = { ...(o.headers ?? {}) };
    if (this.opts.token) headers.authorization = `Bearer ${this.opts.token}`;
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    const res = await this.f(`${this.base}${path}${qs ? `?${qs}` : ''}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal: o.signal });
    if (!res.ok) {
      let e: any = null;
      try { e = await res.json(); } catch { /* not json */ }
      throw new NagApiError(res.status, e?.error?.code ?? 'http_error', e?.error?.message ?? `HTTP ${res.status}`, e?.error?.details);
    }
    return res;
  }

  private async *streamImpl(signal?: AbortSignal): AsyncGenerator<T.NagEvent> {
    const res = await this.raw('GET', '/v1/events/stream', { signal, headers: { accept: 'text/event-stream' } });
    yield* parseSse(res.body!);
  }

  private crud<In, Out, Upd = Partial<In>>(path: string) {
    return {
      list: (query?: Q) => this.request<T.List<Out>>('GET', path, { query }).then((r) => r.data),
      get: (id: string) => this.request<Out>('GET', `${path}/${id}`),
      create: (body: In) => this.request<Out>('POST', path, { body }),
      update: (id: string, body: Upd) => this.request<Out>('PATCH', `${path}/${id}`, { body }),
      delete: (id: string) => this.request<void>('DELETE', `${path}/${id}`),
    };
  }

  account = { get: () => this.request<T.Account>('GET', '/v1/account') };
  items = this.crud<T.ItemInput, T.Item>('/v1/items');
  schedules = this.crud<T.ScheduleInput, T.Schedule, T.ScheduleUpdate>('/v1/schedules');
  devices = {
    ...this.crud<{ name: string; item_id?: string | null }, T.Device, { name?: string; item_id?: string | null }>('/v1/devices'),
    /** Returns the device token ONCE; flash/provision it onto the puck. */
    create: (body: { name: string; item_id?: string | null }) => this.request<T.DeviceCreated>('POST', '/v1/devices', { body }),
    /** Replace the token (the old one stops working). */
    rotateToken: (id: string) => this.request<{ token: string }>('POST', `/v1/devices/${id}/token`),
  };
  apiKeys = {
    list: () => this.request<T.List<{ id: string; name: string }>>('GET', '/v1/api-keys').then((r) => r.data),
    create: (name: string) => this.request<{ id: string; name: string; token: string }>('POST', '/v1/api-keys', { body: { name } }),
    delete: (id: string) => this.request<void>('DELETE', `/v1/api-keys/${id}`),
  };

  proof = {
    /** Tell NAG a task was done. Resolves the item's open nag sessions immediately. */
    report: (p: T.ProofInput) => this.request<T.ProofResult>('POST', '/v1/proof', { body: { source: 'sdk', ...p } }),
    list: (q: { item_id?: string; limit?: number } = {}) => this.request<T.List<T.ProofEvent>>('GET', '/v1/proof-events', { query: q }).then((r) => r.data),
  };

  nagSessions = {
    list: (q: { status?: 'open' | 'resolved' | 'expired'; item_id?: string; limit?: number } = {}) =>
      this.request<T.List<T.NagSession>>('GET', '/v1/nag-sessions', { query: q }).then((r) => r.data),
    get: (id: string) => this.request<T.NagSession>('GET', `/v1/nag-sessions/${id}`),
  };

  channels = {
    ...this.crud<T.ChannelInput, T.Channel, Partial<Omit<T.ChannelInput, 'type'>>>('/v1/channels'),
    test: (id: string) => this.request<{ ok: boolean; error?: string }>('POST', `/v1/channels/${id}/test`),
    /** Register your own delivery: NAG POSTs every notification (signed) to `url`. See `serveChannel` in nag-sdk/node. */
    registerWebhook: (c: { name: string; url: string; secret?: string; headers?: Record<string, string> }) =>
      this.request<T.Channel>('POST', '/v1/channels', { body: { type: 'webhook', name: c.name, config: { url: c.url, secret: c.secret, headers: c.headers } } }),
  };

  subscriptions = this.crud<T.SubscriptionInput, T.Subscription>('/v1/webhook-subscriptions');

  events = {
    /**
     * Subscribe to the server-sent event stream. Returns a function that closes it.
     * Reconnects automatically (with a 2 s delay) unless `reconnect: false`.
     */
    subscribe: (handler: (e: T.NagEvent) => void, o: { types?: T.NagEventType[]; reconnect?: boolean; onError?: (e: unknown) => void } = {}) => {
      const ctl = new AbortController();
      const run = async () => {
        while (!ctl.signal.aborted) {
          try {
            const res = await this.raw('GET', '/v1/events/stream', { signal: ctl.signal, headers: { accept: 'text/event-stream' } });
            for await (const e of parseSse(res.body!)) if (!o.types || o.types.includes(e.type)) handler(e);
          } catch (err) { if (ctl.signal.aborted) return; o.onError?.(err); }
          if (o.reconnect === false) return;
          await new Promise((r) => setTimeout(r, 2000));
        }
      };
      void run();
      return () => ctl.abort();
    },
    /** Same as subscribe, as an async iterator: `for await (const e of nag.events.stream(signal))`. */
    stream: (signal?: AbortSignal): AsyncGenerator<T.NagEvent> => this.streamImpl(signal),
  };
}

export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<T.NagEvent> {
  const reader = body.getReader(); const dec = new TextDecoder(); let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      if (data) yield JSON.parse(data) as T.NagEvent;
    }
  }
}
