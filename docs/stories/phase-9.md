# Phase 9 stories

## PARK-015 — Safe production startup

As an operator, I want the API to fail fast on unsafe production configuration.

Acceptance criteria:

- Production startup requires database and Stripe credentials.
- Stripe secret and webhook key formats are validated without logging values.
- Platform fee and port values are range-checked.
- Multiple frontend origins are supported, while wildcard CORS is rejected in production.
- Nest shutdown hooks are enabled for clean database and scheduler shutdown.

## PARK-016 — Browser and integration hardening

As a user, I want the web app and Stripe Payment Element to run behind basic
browser security protections.

Acceptance criteria:

- The frontend sends security headers including CSP, frame protection, and
  referrer policy.
- CSP permits the configured API origin and Stripe-hosted payment resources.
- The local runbook documents migrations, Stripe webhook forwarding, and the
  required refund and transfer events.

Validation:

- Environment validation has unit coverage.
- Backend lint, build, and tests pass.
- Frontend lint and production build pass.
