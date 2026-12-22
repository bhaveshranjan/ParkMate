# Working on ParkMate

Read the nearest package instructions and the relevant story under [docs/stories](docs/stories). The web client lives in `frontend`. The NestJS API, PostGIS migrations and payment simulators live in `backend`. Each package has its own lockfile. Use Node 24 and npm.

## Product rules

- The interactive example is local to the browser. Never let its sample places or reservations enter the live API. Keep the sandbox disclosure visible.
- Treat reservation windows as half-open. A stay may end exactly when another begins. Never round an unbookable gap into a valid stay. The minimum is ten minutes.
- Store instants in UTC, expand host hours in the listing's zone and display Indian booking times in IST. Verify midnight and elapsed starts.
- Calculate fares in integer paise on the server. Preserve the booked provider and booked fee on retries. Never accept a client-supplied final price or mark a paid booking confirmed from a browser redirect.
- Preserve the database overlap constraint, the offer counter lock and request-key checks. For competing drivers, require a single success. For a repeated request, return the original reservation only for the same driver and interval.
- Keep hosts' source addresses intact. Add regression coverage for a new alias and for unrelated search terms. Never log tokens, webhook bodies, real user contact details or connection strings.

## Flexible starts

Keep suggestions optional. Preserve the selected duration when the driver edits an arrival. The picker may suggest a move of at most five minutes inside a single opening. A tie goes to the nearest start, then the earlier one. If the algorithm changes, first run `node scripts/check-starts.mjs` and inspect the independent comparison. Explain changes before regenerating the benchmark. Verify both drivers on the disposable database with the full suite. Do not convert simulated capacity into a claim about actual demand.

## Checks and delivery

1. Write a regression for the observed issue. Run the affected package's `npm test`, `npm run lint` and `npm run build`.
2. After a schema, API or cross-package change, run `bash scripts/verify.sh` from the root. It creates and removes its own PostGIS container. Never run cleanup tests or simulations against shared databases. Use a new numbered SQL migration and test upgrades as well as clean installs.
3. In a browser, test short and long stays, cancel the sample booking, search for Bengaluru and check a narrow screen. Keep the real checkout and example flow separate.
4. Keep releases scoped to the intended project and environment. After a release, run `node scripts/smoke.mjs`. It reads public endpoints only. A successful build alone does not verify the database.
5. Document the change, model and effort where recorded, observable checks, limitations and a commit link. Report any unverified item plainly. Never publish raw chat logs or environment files.
