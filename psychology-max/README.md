# Isolated MAX worker: Психология Саморазвитие

This is a separate Cloudflare Worker project. It is intentionally not wired into the production PRO Football Worker.

## Isolation guarantees

- Worker name: `psychology-max-channel-test`
- D1 database: `psychology-max-test` (must be created separately)
- Separate Worker secrets and variables
- No Telegram bindings, no PRO Football D1, no PRO Durable Objects
- No webhook subscription or recovery action is run by this project
- The Psychology destination is stored only in this Worker’s own D1 settings table after an authenticated channel event; there is no fallback to PRO Football settings
- Forecasts/scheduled pins are not used; posts are never pinned

## Schedule

Two posts per day at 10:00 and 19:00 Moscow time. Cron is UTC: 07:00 and 16:00. The Worker checks local Moscow time before processing.

## Provisioning (not yet executed)

From this directory, create a new D1 database and save its returned ID:

```sh
npx wrangler d1 create psychology-max-test
```

Save the returned ID as the GitHub Actions secret `PSYCHOLOGY_D1_DATABASE_ID`. The isolated deployment workflow injects it into this Worker config. Then initialize only this database:

```sh
npx wrangler d1 execute psychology-max-test --remote --file=./schema.sql
```

Set secrets on this Worker only:

```sh
npx wrangler secret put MAX_BOT_TOKEN
npx wrangler secret put ADMIN_KEY
npx wrangler secret put PSYCHOLOGY_FORWARD_SECRET
```

The test Worker receives channel add/remove events only through its authenticated `/internal/max-event` endpoint. After this Worker is deployed, configure the production repository secrets `PSYCHOLOGY_EVENT_FORWARD_URL` (the full Worker URL plus `/internal/max-event`) and `PSYCHOLOGY_FORWARD_SECRET` (the same random value as the test Worker secret). The production webhook change in this branch preserves the existing PRO Football channel and forwards only additional channel events when both values are configured. It does not create a second MAX webhook subscription.

Do not add the bot to the test channel until both Workers are deployed with the same forwarding secret. The PRO Football Worker must first be updated from this branch through the reviewed production deployment path.

Deploy explicitly from this directory:

```sh
npx wrangler deploy --config wrangler.jsonc
```

Do not deploy the root `wrangler.jsonc` or run the root production deploy workflow for this project.

## Manual smoke test

`GET /health` reports configuration presence only. Authenticated `POST /admin/run` publishes a real post, so do not call it until the test channel has been linked and bot permissions have been verified.

## Free-tier limits

Text and image generation use Cloudflare Workers AI. Cloudflare currently includes 10,000 Neurons per day at no charge; this worker generates at most two scheduled posts per day. The allowance is shared across Workers in the same Cloudflare account, including PRO Football. On a Cloudflare Free plan, requests stop when the daily free allocation is exhausted; on a paid plan, usage above the free allocation can be billed. Check account usage before enabling this Worker.

## Editorial safeguards

The model must return a Russian-language practical psychology/self-development post and a visual prompt for a clean 16:9 image without text, logos, or watermarks. The Worker rejects short/empty content, retries generation once, avoids repeating recently used topic keys, records publication state, and never pins posts.

A network timeout during MAX send is recorded as `unknown`, not blindly retried, to avoid duplicate posts.
