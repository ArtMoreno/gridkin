# GridKin provider integrations

GridKin's provider layer is intentionally small. A provider converts remote or exported data into daily records; the calendar, tooltips, SQLite persistence, deduplication, and manual-entry rules remain shared.

## Privacy contract

- Request read-only scopes unless a provider cannot function without write access.
- Import fitness summaries, not clinical records.
- Keep provider tokens in the operating system credential manager.
- Store imported records locally in `provider_records`.
- Never send Apple Health exports, tracker entries, or imported records through the OAuth relay.
- Disconnecting preserves history by default. Permanent provider-data deletion must be explicit.

## Record contract

Each adapter returns:

```ts
interface ProviderRecord {
  provider: ProviderKey;
  externalId: string;
  date: string; // YYYY-MM-DD in the activity's local timezone
  metricType:
    | "steps"
    | "active_energy"
    | "distance"
    | "exercise_minutes"
    | "sleep_minutes"
    | "workout_minutes"
    | "workout_count";
  numericValue: number;
  unit: string;
  activityType: string | null;
  sourceLabel: string | null;
  metadataJson: string | null;
}
```

`provider + externalId` must remain stable so re-syncing updates a record instead of duplicating it.

## Existing adapters

### Apple Health

The Rust streaming parser accepts Apple's original export ZIP or the extracted `export.xml`. It imports steps, active energy, walking/running/cycling/swimming distance, exercise minutes, asleep intervals, and workouts.

Apple exports can contain overlapping iPhone and Apple Watch measurements. For additive daily quantities, GridKin groups by source and retains the largest source total for the day instead of summing overlapping devices.

### Strava

The desktop app supports OAuth through a local loopback callback at:

```text
http://127.0.0.1:42831/callback
```

For a personal/self-hosted build, set the Strava application's callback domain to `127.0.0.1` and enter the client ID and secret in GridKin. Secrets and refresh tokens are stored in Windows Credential Manager.

For a public build, deploy the stateless relay under `oauth-relay/` and register its HTTPS callback URL with Strava. Do not embed the community client secret in the desktop binary.

### CSV

Required headers:

```csv
date,metric_type,value,unit,external_id,activity_type,source_label
2026-07-27,steps,10432,count,steps-2026-07-27,,Pedometer
2026-07-27,workout_minutes,42,min,run-8821,Run,Running App
```

`external_id`, `activity_type`, and `source_label` may be blank.

### JSON

JSON files contain an array of `ProviderRecord` objects. `provider` is replaced with `json` during import.

## Community adapter targets

### Fitbit

Recommended scopes: activity, sleep, and profile identity only when needed for the connected-account label. Map daily activity summaries to steps, active energy, distance, and exercise minutes; map activity logs to workout records.

### Oura

Recommended scopes: `daily`, `workout`, and optionally `heartrate`. Map daily activity, sleep, readiness-adjacent activity summaries, and workouts. Do not convert readiness scores into medical or health recommendations.

### WHOOP

Recommended scopes: `read:workout`, `read:sleep`, and optionally `read:recovery`. Map workouts and sleep duration. Keep recovery/strain values as display-only custom metrics rather than treating them as success or failure.

### Health Connect

Health Connect is device-local on Android. It requires an Android companion application, similar to the future native Apple Health companion. Do not route Health Connect records through the OAuth relay.

## Adapter checklist

1. Add the `ProviderKey`.
2. Implement authorization/import in Rust.
3. Return the shared `ImportPayload`.
4. Store secrets in keyring, never SQLite.
5. Add deterministic external IDs.
6. Test date boundaries, pagination, token refresh, duplicates, and disconnect.
7. Document provider review requirements and branding rules.
