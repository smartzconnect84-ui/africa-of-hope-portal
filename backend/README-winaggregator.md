# WINLIB (WinAggregator) payments — MTN MoMo and Orange Money

Three Edge Functions implement school-initiated incoming collections. They use
the official WINLIB API on `https://winaggregator.com`, confirmed from
`https://winaggregator.com/api/v1/openapi.json` and the dashboard API reference
on 2027-01-02.

**Incoming collections only.** Every function here takes money in. There is no
withdrawal, transfer, payout, refund, salary or vendor path, and none may be
added: staff payments and all disbursements are handled in the WINLIB
dashboard. The payments function reports `"mode": "incoming_only"` and the
webhook logs but ignores `payout.*` and `refund.*` events.

| Piece | Path | Purpose |
| --- | --- | --- |
| `winaggregator-payments` | `backend/functions/winaggregator-payments/index.ts` | Authenticated: starts a student collection, re-reads its status, reconciles against `GET /api/v1/payments`. Holds the merchant credentials. |
| `winaggregator-donations` | `backend/functions/winaggregator-donations/index.ts` | Public (no JWT): starts a gift and reads its status by reference. Donors do not need a portal account. |
| `winaggregator-webhook` | `backend/functions/winaggregator-webhook/index.ts` | Public, signature-verified callback receiver: audit, dedupe, provider verification, matching to a fee **or** a donation, finance notification. |

Synced copies live under `supabase/functions/` for deployment. Apply the same
change to both folders.

## WINLIB API contract

Base URL: `https://winaggregator.com` (override only if needed with
`WINAGGREGATOR_API_BASE`).

### Auth and idempotency

```http
Authorization: Bearer $WINLIB_API_KEY
Idempotency-Key: AOH-<unique-attempt-id>
Content-Type: application/json
```

`WINLIB_API_KEY` must be a merchant secret key from the WINLIB API keys page:
test keys start with `wk_test_`, live keys start with `wk_live_`. The functions
reject any other value as not configured so an old secret or placeholder never
reaches the API.

### Collect (MTN MoMo or Orange Money)

```http
POST /api/v1/mtn/payments
POST /api/v1/orange/payments
```

Body:

```json
{
  "amount": 1000,
  "currency": "LRD",
  "phone": "231881234567",
  "external_id": "AOH-ORDER-1042"
}
```

- `amount` is an **integer in minor units**: `1000` means `10.00`. The portal
  stores major units and converts with `Math.round(amount * 100)`.
- `currency` is `LRD` or `USD`.
- `phone` accepts local, `231` and `+231` formats. The portal validates the
  number, checks the network prefix, and sends `231` plus the 9-digit number.
- `external_id` is the portal's `AOH-...` reference. It is also sent as the
  `Idempotency-Key` header. It is stored on
  `payment_submissions.external_reference` / `donations.external_reference`.
- `Idempotency-Key` is a header, never a JSON field.
- Response `202` means **queued, not paid**: `{ "id": "pay_...", "status":
  "queued", ... }`. A `200` means a replay of the original payment for the same
  idempotency key; `409` is an idempotency conflict or duplicate reference.
- The returned `id` is saved as `provider_reference_id`. It is never discarded.

### Status

```http
GET /api/v1/mtn/payments/{id}
GET /api/v1/orange/payments/{id}
Authorization: Bearer $WINLIB_API_KEY
```

Documented statuses: `succeeded`, `failed`, `pending`, `queued`, `submitting`,
`requires_action`, `unknown`. Only `succeeded` means the money arrived, and the
functions also compare the returned `amount` (minor units), `currency` and
`external_id` with the request. `failed` responses can include `failure_code`.

### Webhooks

WINLIB sends signed POST requests to the URL on the dashboard **Webhooks**
page. Headers (confirmed from the dashboard API reference):

| Header | Meaning |
| --- | --- |
| `X-Winlib-Timestamp` | Unix time in seconds. Reject older or newer than 5 minutes. |
| `X-Winlib-Signature` | Hex HMAC-SHA256 of `"{timestamp}.{raw body}"` keyed with `WINLIB_WEBHOOK_SECRET`. |
| `X-Winlib-Delivery` | Unique per event and reused across retries. Use as the idempotency key. |

Example body:

```json
{
  "id": "pay_8f2c41d0a9e3",
  "event": "collection.succeeded",
  "environment": "live",
  "provider": "mtn",
  "amount": 1000,
  "currency": "LRD",
  "status": "succeeded"
}
```

Events: `collection.succeeded`, `collection.failed`, `payout.succeeded`,
`payout.failed`, `refund.succeeded`, `refund.failed`.

- Verify the signature against the **raw** request bytes, then check freshness.
- Read the Winlib payment id from `body.id` and the rail from `body.provider`
  (`mtn`, `orange`, `stripe`) only after the signature passes.
- Cross-check `collection.*` events with `GET /api/v1/{provider}/payments/{id}`.
  A callback alone is never treated as proof.
- Match by `provider_reference_id = body.id`, then by `external_id` against
  `external_reference` / `transaction_reference`.
- Deduplicate on `(provider, X-Winlib-Delivery)` and refuse to settle a success
  reference twice.
- Write the audit row to `payment_webhook_events` (including rejected
  signatures). Payout and refund events are logged and acknowledged without
  changing any payment record.
- A verified `collection.succeeded` sets `provider_verified` on the submission
  or donation. It does **not** confirm it or post to `fee_transactions`: finance
  still runs `review_payment` / `review_donation`, which also supplies the USD
  amount for LRD payments.
- A verified `collection.failed` sets `provider_status = FAILED` and
  `provider_error` from `failure_code`. It never marks a row verified.

## Webhook 503 investigation (2027-01-02)

Checked the deployed function and Supabase logs:

- `winaggregator-webhook` is ACTIVE (version 20), deployed with
  `verify_jwt = false`, and its URL returns HTTP 200 on a GET probe.
- The probe reported `"configured": false` because no `WINLIB_WEBHOOK_SECRET`
  existed. The old function answers HTTP **503** whenever its signing secret is
  missing.
- Supabase edge and function logs for the failure dates (2026-12-18/19,
  12-25/26, 12-27/28 and 12-28/29) contain **no requests** to
  `winaggregator-webhook`.
- The URL shown in the WINLIB dashboard report
  (`https://gatnzfjpuokopqyksoqy.supabase.co/...`) uses the wrong project
  reference. The real project is `gatnzfjpuokopqyksqoy`; the reported host does
  not resolve in DNS.

So the failures have two causes: the dashboard URL must be corrected to
`https://gatnzfjpuokopqyksqoy.supabase.co/functions/v1/winaggregator-webhook`,
and the endpoint needs `WINLIB_WEBHOOK_SECRET`. Do not create another webhook
endpoint; disable or remove the duplicate one. The function must also be
redeployed with the new-platform code before it will accept the new payloads.

## Environment variables (Supabase → Edge Functions → Secrets)

| Secret | Required | Notes |
| --- | --- | --- |
| `WINLIB_API_KEY` | Yes | Merchant API secret key from WINLIB. Must start `wk_test_` or `wk_live_`. Server-side only. |
| `WINLIB_WEBHOOK_SECRET` | Yes (webhook) | Signing secret of the enabled WINLIB webhook endpoint. |
| `WINAGGREGATOR_API_BASE` | No | Defaults to `https://winaggregator.com`. |
| `WINAGGREGATOR_STRIPE_BASE` | No | Enables the optional card rail. |
| `STRIPE_SECRET_KEY` | No | Verifies card payment intents with Stripe's own API. |
| `DONATION_ALLOWED_ORIGINS` | No | Comma-separated origins allowed to call the donations function. |

Never put a key or signing secret in the repo, a frontend file, a command, or a
chat message. Replace any old `WINAGGREGATOR_SECRET_STRING` /
`WINAGGREGATOR_COMPANY_NAME` credentials with the two secrets above.

## Deployment checklist

Deploy `winaggregator-payments`, `winaggregator-donations` and
`winaggregator-webhook` with the existing JWT settings:

- `winaggregator-payments`: `verify_jwt = true`
- `winaggregator-donations`: `verify_jwt = false`
- `winaggregator-webhook`: `verify_jwt = false`

Then:

1. Replace `WINLIB_API_KEY` with the `wk_test_...` key (or `wk_live_...` after
   business approval).
2. Save the webhook signing secret as `WINLIB_WEBHOOK_SECRET`.
3. In WINLIB Webhooks, correct the enabled endpoint URL and disable the
   duplicate endpoint.
4. Run `node scripts/register-winaggregator-webhook.mjs` and confirm HTTP 200
   with `"configured": true`.
5. Run payment tests with test credentials before switching to the live key.

## Payment states shown to students

| Student sees | Meaning |
| --- | --- |
| Payment request sent / waiting | `202` accepted (`queued`/`pending`/`submitting`). The payer approves the PIN prompt on the phone. |
| Payment verified by provider | Status endpoint says `succeeded` and amount, currency and external id match. The submission is still pending for finance. |
| Payment failed | Status endpoint says `failed`, or the provider rejected the request. Nothing was credited. |

`pending`/`queued` is never treated as declined and never as paid. A transport
failure or 5xx leaves the submission pending with a diagnostic because the
wallet may still have been prompted.

## Currencies and phone numbers

- MTN MoMo: `LRD` and `USD`.
- Orange Money: `LRD` and `USD`.
- Stripe cards (optional, gated): `USD` only.
- Liberian numbers accepted as local (`07...`), `231...` or `+231...`.
  MTN numbers start `055` or `088`; Orange numbers start `077`. The provider
  remains the authority on wallet ownership.
