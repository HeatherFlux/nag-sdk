# nag-sdk

Typed TypeScript client for the [NAG](../ARCHITECTURE.md) HTTP API (v1). Zero runtime dependencies; uses the platform `fetch`
(Node ≥ 20, browsers, Deno, Bun). Use it to build NAG into Home Assistant add-ons, websites, management tools, and AI tools.

## License

- **Code** (source, firmware, scripts, config) is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).
- **Documentation and design files** (READMEs, ARCHITECTURE.md, SUMMARY.md, DECISIONS.md, diagrams, hardware/3D-printable designs) are licensed under [CC BY-NC-SA 4.0](LICENSE-docs).

You may use, study, remix and share this for non-commercial purposes. Commercial use is not permitted: you may not sell it or build a commercial product from it. To ask about anything else, contact the repository owner.

```bash
pnpm add nag-sdk     # once published; until then: pnpm build && pnpm pack
```

## Quick start

```ts
import { NagClient } from 'nag-sdk';

const { client: nag } = await NagClient.register('http://localhost:8787', { email: 'me@example.com', password: 'a-long-password' });
// or: const nag = new NagClient({ baseUrl, token })   // an API key from nag.apiKeys.create('home-assistant')
```

### Report proof (anything can vouch)
```ts
await nag.proof.report({ item_id, source: 'home-assistant', note: 'toothbrush dock lifted' });   // stops nagging immediately
```

### Create a schedule
```ts
const item = await nag.items.create({ name: 'Blood pressure pills', kind: 'pills' });
await nag.schedules.create({
  item_id: item.id, name: 'Morning', times: ['08:00'], timezone: 'Europe/London',
  min_weight_decrease_g: 0.3,                         // must come back lighter (omit for non-pills)
  escalation: { initial_interval_s: 300, factor: 0.6, min_interval_s: 45, max_duration_s: 4 * 3600 },
});
```

### Subscribe to nag events
```ts
const stop = nag.events.subscribe((e) => console.log(e.type, e.data), { types: ['nag.started', 'nag.escalated', 'nag.resolved'] });
// or: for await (const e of nag.events.stream(signal)) { … }
// or server-to-server: await nag.subscriptions.create({ url, secret, events: ['nag.resolved'] })  + verifySignature() from 'nag-sdk/node'
```
Event types: `nag.started`, `nag.escalated`, `nag.resolved`, `nag.expired`, `proof.received`, `device.offline`.

### Register a custom notification channel
```ts
import { serveChannel } from 'nag-sdk/node';
await serveChannel({ port: 9000, secret }, async (n) => { /* send the SMS / Discord message / buzzer here */ });
await nag.channels.registerWebhook({ name: 'my sms bridge', url: 'http://my-host:9000/', secret });
```
NAG signs each delivery (`X-Nag-Signature`); `serveChannel` verifies it. Channels that live *inside* the server are written
against the `NotificationChannel` interface instead (see `nag-backend/docs/CHANNELS.md`).

### Other resources
`nag.devices` (create returns the device token once; `rotateToken`), `nag.schedules`, `nag.items`, `nag.nagSessions.list({status:'open'})`,
`nag.proof.list`, `nag.channels`, `nag.apiKeys`, and `nag.request(method, path)` for anything not wrapped. Errors throw `NagApiError {status, code, message}`.

Runnable versions are in [`examples/`](examples) (`NAG_URL`, `NAG_TOKEN`; see `.env.example`).

## Develop
`pnpm test` (mocked fetch, SSE parser, signatures, receiver) · `pnpm build` · types mirror `nag-backend/openapi.json`.
