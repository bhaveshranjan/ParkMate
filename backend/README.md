# ParkMate backend

NestJS API for availability, reservations, payments, Stripe Connect onboarding,
refunds, and host transfers. The API is served under `/api`.

## Local development

From the repository root:

```bash
docker compose up -d --wait postgres
cd backend
npm ci
npm run db:migrate
npm run start:dev
```

Run the frontend in another terminal:

```bash
cd frontend
npm ci
npm run dev
```

The API is available at `http://localhost:3001/api` and the frontend at
`http://localhost:3000`. pgAdmin is available at `http://localhost:5050` with
the development credentials in `docker-compose.yml`.

## Stripe local webhooks

Use a Stripe sandbox or test mode key. Keep the CLI process running while
testing payments, refunds, and host transfers:

```bash
stripe listen \
  --events "payment_intent.succeeded,payment_intent.processing,payment_intent.payment_failed,payment_intent.canceled,payment_intent.requires_action,refund.created,refund.updated,refund.failed,transfer.created,transfer.updated,transfer.reversed" \
  --forward-to localhost:3001/api/payments/webhooks/stripe
```

Copy the displayed `whsec_...` value into `STRIPE_WEBHOOK_SECRET`. The Stripe
secret or restricted key stays backend-only; use a restricted key with only the
permissions required by the integration where possible.

## Environment

Use Node 24. The local development defaults target the Docker Compose database. Supply environment variables to the process when using another database. For a local configuration file, build first and start with `node --env-file=.env dist/main.js`. The migration script reads DATABASE_URL from the process environment.

In production set DATABASE_URL, JWT_SECRET, FRONTEND_ORIGIN, STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET for the default Stripe path. Use a unique signing secret, an exact list of allowed web origins, a verified database certificate where needed and test-mode credentials. CRON_SECRET authenticates the daily host-transfer job. No provider credentials are required for the browser example.

PAYMENT_PROVIDER defaults to stripe. The optional cashfree_sandbox path needs sandbox credentials and a configured vendor mapping. Keep it disabled until the provider setup is verified. [The current pricing rules](src/modules/reservations/booking-policy.ts) supersede early story documents.

## Checks

From here, run `npm run lint`, `npm test` and `npm run build` for fast checks. From the root, run `bash scripts/verify.sh` to include migration replay, API tests and both provider simulations. That command manages its own disposable loopback PostGIS database. The integration and simulation scripts require a local database ending in _test. Do not run them against shared data.
