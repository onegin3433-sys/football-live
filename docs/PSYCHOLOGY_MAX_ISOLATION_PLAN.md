# Psychology MAX channel — isolated rollout plan

Target channel: https://max.ru/channel_neww
Working branch: test/psychology-max-channel

## Non-negotiable isolation

- Do not deploy this branch to the production Worker.
- Do not run the existing MAX recovery workflow: it deletes and recreates the production webhook subscription.
- Do not change the existing `football-live` D1 database, Worker secrets, MAX_BOT_TOKEN, Telegram settings, or PRO Football schedules.
- Do not add the production bot to the test channel until channel routing is made safe.

## Findings in the current production code

The current MAX webhook handler in `src/index.js` handles every channel `bot_added` update by writing its `chat_id` to the single Durable Object key `max-channel-id`. A `bot_removed` update deletes that same key. MAX publishing/status routes read this one value. This is a real cross-channel overwrite hazard.

The MAX publisher workflow also has a recovery action that deletes the current production subscription before restoring it. It must not be used as a test mechanism.

## Required target architecture

1. A channel registry keyed by stable channel/chat ID, with an explicit logical key (`pro-football`, `psychology-test`) and independent settings.
2. PRO Football remains the default legacy route until an explicit migration is approved. A new channel event must never replace the PRO Football route.
3. Psychology content runs in a separate Worker, separate D1 database, separate Durable Object namespace, and separate Cron schedule. It may share the MAX bot token only after routing and webhook event handling are made safe.
4. Every publish job must receive an explicit destination channel ID. No publisher may silently fall back to a globally stored channel ID.
5. The test Worker must have a separate MAX publishing workflow/environment and must not invoke the production recovery path.
6. Webhook event handling must be idempotent and must verify the configured webhook secret. Channel removal may only disable the matching registry entry; it must not clear unrelated channels.

## Rollout gates

- Gate A: implement and test multi-channel registry and explicit destination routing in this branch.
- Gate B: verify webhook subscription behavior and safe event routing without changing the production subscription.
- Gate C: create isolated Cloudflare Worker + D1 resources and configure separate secrets/vars.
- Gate D: only after explicit approval, deploy the minimal production-side compatibility change needed to prevent the existing single-channel handler from overwriting PRO Football.
- Gate E: add the bot to the test channel and verify test-only publication, schedules, logs, and failure handling.

## MAX API constraints

Use `https://platform-api2.max.ru` and Authorization header. Official MAX documentation says production should use Webhook; Long Polling is for development/testing and is not suitable for production. Webhook endpoints must use HTTPS on port 443, and return HTTP 200 within 30 seconds. The API exposes GET /subscriptions to inspect active subscriptions. Do not assume that a second subscription will be isolated: if multiple endpoints receive the same bot event, each handler must be safe.

Official docs:
- https://dev.max.ru/docs-api/use-cases/event-notifications
- https://dev.max.ru/docs-api/methods/POST/subscriptions
- https://dev.max.ru/docs-api/methods/GET/subscriptions
