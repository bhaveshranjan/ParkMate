# Phase 2 stories

## PARK-003 — Identity and roles

As a driver or space owner, I want an account with a role so that protected actions are limited to the correct user type.

Acceptance criteria:

- Users can register as `DRIVER` or `HOST`.
- Admin accounts cannot be self-registered.
- Users can log in and receive a signed bearer token.
- `GET /api/auth/me` returns the active authenticated account.
- Suspended accounts cannot log in or use an existing token to load their account.
- Driver users cannot create or publish parking listings.

## PARK-004 — Parking-space listings

As a host, I want to create and publish an apartment or office parking listing so that drivers can discover it later.

Acceptance criteria:

- A listing supports apartment, office, driveway, garage, and other space types.
- Hosts can create draft listings.
- Hosts can update only their own listings.
- Admins can update listings across owners.
- Draft listings are not publicly visible.
- Hosts can publish their own listings.
- Public listing reads return only published listings.
- Location is stored as PostGIS geography with latitude and longitude input.
- Listing input is validated at the API boundary.

Implementation commit: `4c770ad feat(phase-2): add identity and protected parking listings`

## Deferred decisions

- Use a dedicated admin provisioning flow rather than allowing admin registration.
- Add photo storage after selecting an object-storage provider.
- Add host verification and listing moderation before production publishing.
- Add password reset, email verification, refresh tokens, and OAuth before production launch.
- Decide whether a host may publish immediately or must wait for admin approval.
