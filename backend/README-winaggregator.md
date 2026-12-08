# WinAggregator payments — three channels (MTN, Orange, Stripe)

Two Edge Functions and two additive migrations implement school-initiated
collections.

| Piece | Path | Purpose |
| --- | --- | --- |
| `winaggregator-payments` | `supabase/functions/winaggregator-payments/index.ts` | Authenticated: starts a collection and re-reads its status. Holds the merchant credentials. |
| `winaggregator-webhook` | `supabase/functions/winaggregator-webhook/index.ts` | Public, signature-verified callback receiver: audit, dedupe, provider verification, finance notification. |
| Migrations | `backend/sql/20261209_winaggregator_providers.sql`, `backend/sql/20261210_stripe_channel.sql` | Provider/status/reference columns and indexes; widened `provider` checks plus `checkout_url` for the card rail. |

Nothing is duplicated: `payment_channels`, `payment_submissions`,
`payment_webhook_events`, `fee_transactions` and `review_payment` keep their
existing shape and meaning. An online collection creates a normal **pending**
submission, so finance reviews and confirms it exactly as before.

## What the provider actually publishes

Confirmed against <https://www.winaggregator-mtn.com/> and the published
OpenAPI document at <https://winaggregator-mtn.com/openapi.json>:

| Rail | Documented route | Status |
| --- | --- | --- |
| MTN MoMo | `POST /api/v1/collection`, `GET /api/v1/collection/status/{reference_id}` | Implemented and live-ready |
| Orange Money | none | Gated; needs a provider-confirmed base URL + key |
| Stripe | none | Gated; needs a provider-confirmed base URL + key |

The paths quoted in integration notes — `POST /api/v1/mtn/payments`,
`POST /api/v1/orange/payments`, `POST /api/v1/stripe/payments` on
`winaggregator.com`, with `Authorization: Bearer $WINLIB_API_KEY` and an
`Idempotency-Key` header — are **not** part of that document. Probed on
2026-12-08:

```text
POST https://winaggregator.com/api/v1/stripe/payments        → 401 {"error":{"message":"Please log in"}}
POST https://winaggregator-mtn.com/api/v1/stripe/payments    → 404 {"detail":"Not Found"}
POST https://winaggregator-mtn.com/api/v1/mtn/payments       → 404 {"detail":"Not Found"}
POST https://winaggregator-mtn.com/api/v1/orange/payments    → 404 {"detail":"Not Found"}
```

So they are dashboard session routes (401 without a browser session, on any
host) rather than a keyed API. Implementing against them would mean inventing a
contract; the adapters therefore keep the documented MTN path and refuse the
other two until the provider confirms a base URL.

### MTN MoMo (documented)

- `POST /api/v1/collection` — body `company_name`, `secret_string`, `amount`
  (string, e.g. `"10.00"`), `currency` (`USD`/`LRD`), `externalID`, `msisdn`
  (`231` + 9-digit national number).
  - `200` → `transaction_status: "SUCCESSFUL"` with `reference_id`, amounts.
  - `202` → `transaction_status: "PENDING"` and a `status_url`; this is **not**
    a failure — the payer simply has not approved yet.
  - `409` → the `externalID` was already charged within 24 hours.
- `GET /api/v1/collection/status/{reference_id}?company_name&secret_string`
  → `SUCCESSFUL | FAILED | PENDING | EXPIRED`.
- Webhooks: `X-Winlib-Signature` = HMAC-SHA256 hex of `"{timestamp}.{raw body}"`
  keyed with the secret string; `X-Winlib-Timestamp` within ~5 minutes;
  `X-Winlib-Delivery` is the idempotency key.
- Authentication is the merchant `secret_string` in the body. **No Bearer token
  and no `Idempotency-Key` header**; idempotency is `externalID`.

### Orange Money (gated)

Enabled only when `WINAGGREGATOR_ORANGE_BASE` **and** `WINLIB_API_KEY` are set.
The request follows the shape in the school's brief (Bearer key,
`Idempotency-Key`, `amount`/`currency`/`phone`/`external_id`). No Orange status
route exists, so an Orange success is recorded **unverified** and finance
confirms it manually. Without the two secrets the function refuses with
`orange_unavailable` **before any charge**, and the UI sends the student to the
manual report form.

### Stripe (gated)

Enabled only when `WINAGGREGATOR_STRIPE_BASE` **and** `WINLIB_API_KEY` are set.
Requests follow the brief exactly:

```http
POST {WINAGGREGATOR_STRIPE_BASE}/api/v1/stripe/payments
Authorization: Bearer $WINLIB_API_KEY
Idempotency-Key: AOH-<uuid>
{"amount": 1000, "currency": "USD", "external_id": "AOH-<uuid>"}
```

- Amounts are sent in **minor units** (cents): the student's `10.00` becomes
  `1000`. The submission stores the major-unit amount, as every other payment
  row does.
- USD only. Orange Money is LRD only; MTN collects LRD and also accepts USD,
  as its published contract allows.
- A creation response can never mean "paid": the payment is recorded pending and
  the hosted checkout URL, when the rail returns one (`checkout_url` or `url`),
  is stored in `payment_submissions.checkout_url` for the student to open.
- Verification uses **Stripe's own documented API** —
  `GET https://api.stripe.com/v1/payment_intents/{id}` with
  `STRIPE_SECRET_KEY` — and requires `status = succeeded` **and**
  `amount_received` in cents equal to what we asked for. Only then is
  `provider_verified` set. Without that key, a card payment stays unverified and
  finance checks it before posting.
- Without the two rail secrets the function refuses with `stripe_unavailable`
  before any request leaves the server.

## Idempotency and record keeping

The portal mints one `AOH-<uuid>` per attempt and sends it as `externalID`
(MTN), `Idempotency-Key` (Orange, Stripe) and `external_id` (Orange, Stripe).
It is stored unique on `payment_submissions.external_reference`; a retry
returns the existing submission instead of charging twice. Every row records
provider, amount, currency, payer phone (empty for cards), external reference,
provider reference, provider status, checked-at, error and the checkout URL.

## Credentials still required

| Secret | Rail | Status |
| --- | --- | --- |
| `WINAGGREGATOR_COMPANY_NAME` | MTN | **Missing** — required |
| `WINAGGREGATOR_SECRET_STRING` | MTN | **Missing** — required |
| `WINAGGREGATOR_API_BASE` | MTN | optional, default `https://winaggregator-mtn.com` |
| `WINLIB_API_KEY` | Orange + Stripe | **Missing** — the provider must confirm which key, and for which host |
| `WINAGGREGATOR_ORANGE_BASE` | Orange | **Missing** — provider-confirmed base URL |
| `WINAGGREGATOR_ORANGE_SECRET_STRING` | Orange | optional, signs Orange callbacks |
| `WINAGGREGATOR_ORANGE_COMPANY_NAME` | Orange | optional, defaults to the MTN company name |
| `WINAGGREGATOR_STRIPE_BASE` | Stripe | **Missing** — provider-confirmed base URL |
| `STRIPE_SECRET_KEY` | Stripe | **Missing** — the school's own Stripe key, for verification only |

## Verification requirements still outstanding

1. **MTN** — the merchant `company_name` + `secret_string`, so a signed
   collection can be attempted; the published status endpoint is the
   verification mechanism.
2. **Orange** — a provider-confirmed collection base URL, credentials, and the
   status/verification route (or a signed callback contract). Until then Orange
   remains unverified by design.
3. **Stripe** — a provider-confirmed Stripe base URL and which real Stripe
   account settles the charge. If the settlement account is the school's,
   `STRIPE_SECRET_KEY` allows `payment_intent` verification; if WinAggregator
   settles on its own account, its Stripe webhook must be forwarded to us and a
   signing secret supplied.
4. A callback URL registered with the provider (MTN):

```bash
WINAGGREGATOR_COMPANY_NAME=... WINAGGREGATOR_SECRET_STRING=... \
  node scripts/register-winaggregator-webhook.mjs
```

## Payment states

| Student sees | Meaning |
| --- | --- |
| Waiting for approval | Provider accepted the request (`202`/`PENDING`). For mobile money the payer approves the PIN prompt; for cards the checkout is still open. |
| Payment confirmed | Provider reports success **and** the status check agrees (MTN) or Stripe's API confirms the intent and amount (cards). The submission is still `pending` for finance, which posts it and issues a receipt. |
| Payment not completed | `FAILED`/`EXPIRED`, a rejected request, or the provider could not be reached. Nothing was credited to the school. |

`PENDING` is never treated as declined and never as paid. A transport failure
(no HTTP answer) leaves the submission pending with a diagnostic, because the
wallet may still have been prompted.
