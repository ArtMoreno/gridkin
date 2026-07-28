# GridKin OAuth relay

This stateless Cloudflare Worker keeps community Strava client secrets out of the open-source desktop binary.

It:

- signs short-lived OAuth state;
- exchanges Strava authorization codes;
- immediately form-posts tokens to GridKin's loopback callback;
- refreshes Strava access tokens;
- does not use a database, KV, analytics, or token storage.

## Deploy

1. Create a Strava API application.
2. Copy `wrangler.toml.example` to `wrangler.toml`.
3. Set `PUBLIC_BASE_URL` and `STRAVA_CLIENT_ID`.
4. Add `STRAVA_CLIENT_SECRET` and a random `STATE_SECRET` with `wrangler secret put`.
5. Register `{PUBLIC_BASE_URL}/v1/strava/callback` as the Strava redirect.
6. Run `npm install`, `npm run typecheck`, and `npm run deploy`.

The public production URL must use HTTPS. Add rate limiting at the Cloudflare zone before opening the relay to a broad audience.

The desktop's direct/self-hosted OAuth route works without this relay. Wiring the community relay into an official installer requires the deployed relay URL.
