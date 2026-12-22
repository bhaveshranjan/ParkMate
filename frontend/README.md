# ParkMate web app

Use Node 24. Run `npm ci` and `npm run dev` here. The site runs at http://localhost:3000 and defaults to the API at http://localhost:3001/api.

The browser-only [interactive example](src/app/try-parking.tsx) uses [sample windows](src/lib/sample.ts). The [booking picker](src/lib/booking.ts) filters the live host schedule. Keep the two paths separate. Run `npm test` for both sets of checks and `npm run vercel-build` for lint, tests and the production build.

For hosted testing, configure NEXT_PUBLIC_API_BASE_URL with the API URL including /api, plus NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY with a test publishable key. Rebuild after changing these settings. Never put a secret in a public variable. See the [project guide](../README.md) for the complete local setup.
