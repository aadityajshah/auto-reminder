# random-reminder

A Cloudflare Worker that sends randomized love and appreciation reminders via Signal. Built with the [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) using a Durable Object for persistent state, and delivers through the [signal-cli-gateway](https://signal-cli.shahnet.work) Access-gated API.

---

## How It Works

The worker runs a **3-day rolling window** system:

1. A CRON trigger fires every hour between 8 AM and 8 PM UTC
2. On each trigger, the agent checks whether the current 3-day window has expired
3. If a new window is needed, it schedules **1–3 reminders** at random times within the window
4. Each reminder is delivered only during **9 AM–7 PM Eastern Time**
5. Reminders are spaced at least **12 hours apart**
6. A random message is selected from a hardcoded list and sent via Signal through the
   [signal-cli-gateway](https://signal-cli.shahnet.work) (`POST /v2/send`)

### State

The Durable Object persists the following across requests:

| Field | Description |
|---|---|
| `windowStart` | Unix timestamp (ms) when the current 3-day window began |
| `remindersSent` | How many reminders have been sent this window |
| `scheduledCount` | Total reminders planned for this window (1–3) |
| `scheduledTimes` | Array of planned reminder timestamps (ms) |

---

## Project Structure

```
reminders/
├── src/
│   ├── index.ts              # Worker entry point + RandomReminderAgent class
│   └── env.d.ts              # TypeScript environment bindings
├── wrangler.jsonc             # Worker configuration (Durable Objects, CRON)
├── .dev.vars                  # Local secrets — NOT committed (see .dev.vars.example)
├── .dev.vars.example          # Template for .dev.vars
├── package.json
└── tsconfig.json
```

---

## Configuration

All sensitive values are stored in environment variables / secrets — never hardcoded.

### `.dev.vars` (local development)

Copy `.dev.vars.example` to `.dev.vars` and fill in real values:

```bash
cp .dev.vars.example .dev.vars
```

| Variable | Description |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account ID |
| `SIGNAL_API_URL` | Signal gateway base URL (`https://signal-cli.shahnet.work`) |
| `SIGNAL_ACCESS_CLIENT_ID` | Cloudflare Access client id for the gateway |
| `SIGNAL_ACCESS_CLIENT_SECRET` | Cloudflare Access client secret for the gateway |
| `SIGNAL_SENDER` | Linked Signal number (sender) in E.164 format |
| `SIGNAL_RECIPIENT` | Recipient number in E.164 format |
| `TRIGGER_SECRET` | Bearer token required on the `/trigger` endpoint |

### Production secrets (Cloudflare Secrets Store)

Reminders are sent through the [signal-cli-gateway](https://github.com/aadityajshah/signal-cli-gateway)
Access-gated API (`POST /v2/send`). Production binds the gateway credentials from
the **account Secrets Store** (`secrets_store_secrets` in `wrangler.jsonc`), the
same store log-hub and signal-repo-notify use — no per-Worker secrets to set:

| Binding | Store secret | Purpose |
|---|---|---|
| `SIGNAL_ACCESS_CLIENT_ID` | same name | `CF-Access-Client-Id` header |
| `SIGNAL_ACCESS_CLIENT_SECRET` | same name | `CF-Access-Client-Secret` header |
| `SIGNAL_SENDER` | same name | sender number in the request body |
| `SIGNAL_RECIPIENT` | same name | recipient number in the request body |

`SIGNAL_API_URL` is a plain wrangler var (`vars` in `wrangler.jsonc`).
`TRIGGER_SECRET` stays a per-Worker secret (`wrangler secret put TRIGGER_SECRET`) —
it authenticates this worker's own `/trigger` endpoint.

---

## Endpoints

All endpoints require no authentication unless noted.

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/trigger` | Bearer token | Force a scheduling check (or send a test reminder with `?test=true`) |

### `/trigger`

Requires `Authorization: Bearer <TRIGGER_SECRET>` header.

```bash
# Force a scheduling check
curl -X POST https://random-reminder.<your-subdomain>.workers.dev/trigger \
  -H "Authorization: Bearer <TRIGGER_SECRET>"

# Send an immediate test reminder
curl -X POST "https://random-reminder.<your-subdomain>.workers.dev/trigger?test=true" \
  -H "Authorization: Bearer <TRIGGER_SECRET>"
```

---

## Local Development

```bash
# Install dependencies
npm install

# Start local dev server (reads from .dev.vars automatically)
npm run dev
```

Wrangler will read `.dev.vars` for secrets automatically during `wrangler dev`.

---

## Deployment

```bash
# Deploy to production
npm run deploy
```

Make sure all secrets are set via `wrangler secret put` before deploying.

---

## Cloudflare Resources

| Resource | Type | Name |
|---|---|---|
| Worker | Worker | `random-reminder` |
| `REMINDER_AGENT` | Durable Object | `RandomReminderAgent` (SQLite-backed) |

### CRON Schedule

```
0 8-20 * * *
```

Fires at the top of every hour from 8 AM to 8 PM UTC. The agent's internal logic further constrains reminders to 9 AM–7 PM ET.

---

## Webhook Payload

The worker POSTs to `SIGNAL_API_URL/v2/send` with the following JSON body:

```json
{
  "message": "❤️Reminder!  - <reminder text>",
  "number": "<SIGNAL_SENDER>",
  "recipients": ["<SIGNAL_RECIPIENT>"]
}
```

Authentication uses the two Cloudflare Access headers (`CF-Access-Client-Id`,
`CF-Access-Client-Secret`) from the Secrets Store bindings — never
`TRIGGER_SECRET`, which only guards this worker's `/trigger` endpoint. The send
timeout is 60 s to cover the gateway container's 15–45 s cold start after idle.
