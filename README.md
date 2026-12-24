# ParkMate

**A twenty-minute gap can be a useful parking space.** A driver can book the interval between two longer stays. A host can offer a driveway or office space during the hours it would otherwise sit empty.

[Try ParkMate](https://parkmate-web-br.vercel.app/) · [Explore 12 demo spaces](https://parkmate-web-br.vercel.app/demo) · [Codex evidence pack](docs/evidence/README.md) · [Architecture](docs/architecture.md) · [Automated checks](https://github.com/bhaveshranjan/ParkMate/actions/workflows/verify.yml)

[![ParkMate with the twenty-minute Indiranagar example selected](docs/evidence/ParkMate-live.jpg)](https://parkmate-web-br.vercel.app/#demo)

## Two-minute walkthrough

[Open the catalogue](https://parkmate-web-br.vercel.app/demo) and choose Fern Court in Indiranagar. Reserve a 20-minute stay for a simulated ₹20. Try **Simulate a blocked bay** and choose another bay at the same time. Switch to **Space owner** to assign an attendant or close part of a day. Confirm the driver’s practice entry and departure codes. Refresh to start again.

All 12 examples, including the pins, illustrations, schedules, fees and walking distances, are fictional. They stay in browser memory. The published inventory and server-backed gate checks are separate. [Reproduce the checks](docs/evidence/owner-driver.md).

## Owner and driver tools

[Walk through the 23 December release](docs/evidence/owner-driver.md) for private entrance details, calendar controls, map search, final quotes, vehicle checks, entry and exit codes, verified reviews and booking support.

## Can a five-minute change fit a second driver?

Open the [interactive planner](https://parkmate-web-br.vercel.app/planner). A 20-minute stay at 09:05 splits a half-hour opening into two unusable fragments. At 09:00 the same stay leaves ten minutes that a second driver can book. Choose **Fixed** to decline a move or adjust the arrival to explore another option.

The server confirmed both stays in a [two-driver test](scripts/check-two-drivers.mjs). On 17,444 synthetic requests, 32.4% had a better start within five minutes. These are schedule calculations. [See the comparison, assumptions and limits](docs/evidence/validation.md).

## Try the booking rule in one minute

1. Open the [interactive example](https://parkmate-web-br.vercel.app/#demo). The first Bengaluru opening runs from **09:30 to 09:50 IST**. At ₹60 per hour, those 20 minutes cost ₹20 before offers.
2. Change the stay to **60 minutes**. The first gap is too short. The picker moves to **10:40–11:40** and quotes ₹60. Reserve and cancel the demo spot. Switch to Mumbai to see a schedule with no hour-long gap.
3. Choose [Find a space](https://parkmate-web-br.vercel.app/#find) and search for Bangalore or Bengaluru. This reads published listings from the API. Choose an open interval to preview the actual quote. Availability changes over time.

**Sandbox only.** The example uses fixed schedules and resets on reload. The server-backed experience uses accounts and persists bookings. Use test details only. The project does not provide actual parking, payouts or a real-money checkout.

## What the project does

| Driver | Host | Platform |
| --- | --- | --- |
| Search by city, neighbourhood, listing or PIN code. Pick a duration that fits and revisit a booking. | Publish a space with recurring hours, see stays and track earnings. | Recheck availability, prevent overlaps in PostgreSQL, validate payment events and schedule transfer checks. |

The first ten qualifying INR bookings can receive up to ₹50 off each. The app calculates the offer on the server. The default platform fee is 5% of the list price. Existing bookings keep their original payment provider. Stripe test mode is the configured path for the hosted demo. Cashfree sandbox support is optional and has a local simulator.

## Run locally

Use Node 24, npm and Docker with Linux AMD64 support for the PostGIS image. The two packages build independently.

```sh
git clone https://github.com/bhaveshranjan/ParkMate.git
cd ParkMate
npm ci --prefix backend
npm ci --prefix frontend
docker compose up -d --wait postgres
npm run db:migrate --prefix backend
npm run start:dev --prefix backend
```

In a second terminal from the repository root, run `npm run dev --prefix frontend`. Open [the web app](http://localhost:3000) and [API health](http://localhost:3001/api/health). The three-city example works without accounts or payment keys. A new database starts empty. To try persisted inventory, create a test host, publish an opening on a future day, sign out and use a separate driver account.

For optional provider configuration, see [backend setup](backend/README.md) and [frontend setup](frontend/README.md). Use independent test credentials. Keep real secrets outside Git.

## Reproduce the checks

```sh
bash scripts/verify.sh
node scripts/smoke.mjs
```

The first command runs both builds, lint, unit tests, API integration tests, migration replay and two payment simulations on a throwaway database. The second checks the public deployment, including CORS, database health and city aliases. Set WEB_ORIGIN and API_ORIGIN to test another deployment.

[Development instructions](AGENTS.md) · [Story archive](docs/stories) · [Model and effort records](docs/evidence/session-summary.csv) · [Database health](https://parkmate-api-br.vercel.app/api/health)
