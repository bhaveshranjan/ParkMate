# ParkMate backend

NestJS API for availability, reservations, payments, Stripe Connect onboarding,
refunds, and host transfers. The API is served under `/api`.

## Local development

From the repository root:

```bash
docker compose up -d
cd backend
npm install
npm run db:migrate
npm run start:dev
```

Run the frontend in another terminal:

```bash
cd frontend
npm install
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
  --events "payment_intent.succeeded,payment_intent.processing,payment_intent.payment_failed,payment_intent.canceled,payment_intent.requires_action,refund.created,refund.updated,refund.failed,transfer.created,transfer.paid,transfer.failed,transfer.reversed" \
  --forward-to localhost:3001/api/payments/webhooks/stripe
```

Copy the displayed `whsec_...` value into `STRIPE_WEBHOOK_SECRET`. The Stripe
secret or restricted key stays backend-only; use a restricted key with only the
permissions required by the integration where possible.

## Environment

Copy `.env.example` to `.env` and set local values. In production, startup
fails when `DATABASE_URL`, `STRIPE_SECRET_KEY`, or `STRIPE_WEBHOOK_SECRET` is
missing, and wildcard CORS is rejected. `FRONTEND_ORIGIN` accepts a
comma-separated list of allowed origins.

## Checks

```bash
npm run lint
npm test
npm run build
npm run test:e2e
```

The end-to-end suite requires the PostgreSQL container and migrated schema.
Stripe scenarios additionally require a running Stripe CLI forwarder and test
credentials.
