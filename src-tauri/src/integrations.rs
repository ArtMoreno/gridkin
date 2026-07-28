use chrono::{DateTime, NaiveDate, Utc};
use keyring::Entry;
use quick_xml::{events::Event, Reader};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap},
    fs::File,
    io::{BufRead, BufReader, Write},
    net::TcpListener,
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use url::Url;

const CREDENTIAL_SERVICE: &str = "com.artmoreno.gridkin";
const STRAVA_ACCOUNT: &str = "strava-oauth";
const CALLBACK_ADDRESS: &str = "127.0.0.1:42831";
const CALLBACK_URL: &str = "http://127.0.0.1:42831/callback";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderRecord {
    pub provider: String,
    pub external_id: String,
    pub date: String,
    pub metric_type: String,
    pub numeric_value: f64,
    pub unit: String,
    pub activity_type: Option<String>,
    pub source_label: Option<String>,
    pub metadata_json: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPayload {
    pub source: String,
    pub records: Vec<ProviderRecord>,
    pub imported_count: usize,
    pub date_from: Option<String>,
    pub date_to: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StravaCredentials {
    client_id: String,
    client_secret: String,
    access_token: String,
    refresh_token: String,
    expires_at: i64,
    athlete_label: String,
}

#[derive(Debug, Deserialize)]
struct StravaTokenResponse {
    access_token: String,
    refresh_token: String,
    expires_at: i64,
    athlete: Option<StravaAthlete>,
}

#[derive(Debug, Deserialize)]
struct StravaAthlete {
    firstname: Option<String>,
    lastname: Option<String>,
    username: Option<String>,
}

#[derive(Debug, Deserialize)]
struct StravaActivity {
    id: i64,
    name: String,
    #[serde(rename = "type")]
    activity_type: String,
    start_date_local: String,
    elapsed_time: i64,
    moving_time: i64,
    distance: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StravaConnectionResult {
    pub athlete_label: String,
}

fn strava_entry() -> Result<Entry, String> {
    Entry::new(CREDENTIAL_SERVICE, STRAVA_ACCOUNT).map_err(|error| error.to_string())
}

fn read_attr<R: BufRead>(
    reader: &Reader<R>,
    event: &quick_xml::events::BytesStart<'_>,
    name: &[u8],
) -> Option<String> {
    event.attributes().flatten().find_map(|attribute| {
        if attribute.key.as_ref() == name {
            attribute
                .decode_and_unescape_value(reader.decoder())
                .ok()
                .map(|value| value.into_owned())
        } else {
            None
        }
    })
}

fn apple_metric(record_type: &str) -> Option<(&'static str, &'static str)> {
    match record_type {
        "HKQuantityTypeIdentifierStepCount" => Some(("steps", "count")),
        "HKQuantityTypeIdentifierActiveEnergyBurned" => Some(("active_energy", "kcal")),
        "HKQuantityTypeIdentifierDistanceWalkingRunning"
        | "HKQuantityTypeIdentifierDistanceCycling"
        | "HKQuantityTypeIdentifierDistanceSwimming" => Some(("distance", "km")),
        "HKQuantityTypeIdentifierAppleExerciseTime" => Some(("exercise_minutes", "min")),
        _ => None,
    }
}

fn normalize_unit(metric_type: &str, value: f64, unit: &str) -> f64 {
    match (metric_type, unit) {
        ("distance", "m") => value / 1000.0,
        ("distance", "mi") => value * 1.609_344,
        ("active_energy", "kJ") => value / 4.184,
        ("exercise_minutes", "s") => value / 60.0,
        _ => value,
    }
}

fn activity_name(raw: &str) -> String {
    raw.trim_start_matches("HKWorkoutActivityType")
        .replace("TraditionalStrengthTraining", "Strength training")
        .replace("HighIntensityIntervalTraining", "HIIT")
        .replace("Walking", "Walk")
        .replace("Running", "Run")
        .replace("Cycling", "Ride")
        .replace("Swimming", "Swim")
        .replace("Hiking", "Hike")
}

fn parse_apple_xml<R: BufRead>(input: R) -> Result<ImportPayload, String> {
    let mut reader = Reader::from_reader(input);
    reader.config_mut().trim_text(true);
    let mut buffer = Vec::new();
    let mut source_totals: HashMap<(String, String, String, String), f64> = HashMap::new();
    let mut sleep_intervals: HashMap<(String, String), Vec<(i64, i64)>> = HashMap::new();
    let mut workout_totals: BTreeMap<(String, String), (f64, f64)> = BTreeMap::new();
    let mut raw_count = 0usize;

    loop {
        match reader.read_event_into(&mut buffer) {
            Ok(Event::Empty(event)) | Ok(Event::Start(event)) => {
                if event.name().as_ref() == b"Record" {
                    let record_type = read_attr(&reader, &event, b"type").unwrap_or_default();
                    let date = read_attr(&reader, &event, b"startDate")
                        .and_then(|value| value.get(0..10).map(str::to_string));
                    let source = read_attr(&reader, &event, b"sourceName")
                        .unwrap_or_else(|| "Apple Health".into());

                    if record_type == "HKCategoryTypeIdentifierSleepAnalysis" {
                        let category = read_attr(&reader, &event, b"value").unwrap_or_default();
                        if category.contains("Asleep") {
                            if let (Some(date), Some(start), Some(end)) = (
                                date,
                                read_attr(&reader, &event, b"startDate"),
                                read_attr(&reader, &event, b"endDate"),
                            ) {
                                if let (Ok(start), Ok(end)) = (
                                    DateTime::parse_from_str(&start, "%Y-%m-%d %H:%M:%S %z"),
                                    DateTime::parse_from_str(&end, "%Y-%m-%d %H:%M:%S %z"),
                                ) {
                                    sleep_intervals
                                        .entry((date, source))
                                        .or_default()
                                        .push((start.timestamp(), end.timestamp()));
                                    raw_count += 1;
                                }
                            }
                        }
                    } else if let Some((metric_type, canonical_unit)) = apple_metric(&record_type) {
                        if let (Some(date), Some(value)) = (
                            date,
                            read_attr(&reader, &event, b"value")
                                .and_then(|value| value.parse::<f64>().ok()),
                        ) {
                            let unit = read_attr(&reader, &event, b"unit").unwrap_or_default();
                            let value = normalize_unit(metric_type, value, &unit);
                            *source_totals
                                .entry((date, metric_type.into(), canonical_unit.into(), source))
                                .or_default() += value;
                            raw_count += 1;
                        }
                    }
                } else if event.name().as_ref() == b"Workout" {
                    if let (Some(date), Some(duration)) = (
                        read_attr(&reader, &event, b"startDate")
                            .and_then(|value| value.get(0..10).map(str::to_string)),
                        read_attr(&reader, &event, b"duration")
                            .and_then(|value| value.parse::<f64>().ok()),
                    ) {
                        let unit = read_attr(&reader, &event, b"durationUnit").unwrap_or_default();
                        let minutes = if unit.to_lowercase().starts_with("sec") {
                            duration / 60.0
                        } else if unit.to_lowercase().starts_with("hour") {
                            duration * 60.0
                        } else {
                            duration
                        };
                        let activity = activity_name(
                            &read_attr(&reader, &event, b"workoutActivityType")
                                .unwrap_or_else(|| "Workout".into()),
                        );
                        let values = workout_totals.entry((date, activity)).or_default();
                        values.0 += minutes;
                        values.1 += 1.0;
                        raw_count += 1;
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(error) => return Err(format!("Apple Health XML is invalid: {error}")),
            _ => {}
        }
        buffer.clear();
    }

    // Apple exports often contain overlapping iPhone and Watch totals. Taking the
    // largest daily source total avoids counting the same steps twice.
    let mut daily_max: BTreeMap<(String, String, String), (f64, String)> = BTreeMap::new();
    for ((date, metric, unit, source), value) in source_totals {
        let entry = daily_max
            .entry((date, metric, unit))
            .or_insert((value, source.clone()));
        if value > entry.0 {
            *entry = (value, source);
        }
    }
    let mut sleep_max: BTreeMap<String, (f64, String)> = BTreeMap::new();
    for ((date, source), mut intervals) in sleep_intervals {
        intervals.sort_by_key(|interval| interval.0);
        let mut merged_seconds = 0i64;
        let mut current: Option<(i64, i64)> = None;
        for (start, end) in intervals {
            current = match current {
                None => Some((start, end)),
                Some((current_start, current_end)) if start <= current_end => {
                    Some((current_start, current_end.max(end)))
                }
                Some((current_start, current_end)) => {
                    merged_seconds += (current_end - current_start).max(0);
                    Some((start, end))
                }
            };
        }
        if let Some((start, end)) = current {
            merged_seconds += (end - start).max(0);
        }
        let value = merged_seconds as f64 / 60.0;
        let entry = sleep_max.entry(date).or_insert((value, source.clone()));
        if value > entry.0 {
            *entry = (value, source);
        }
    }

    let mut records = Vec::new();
    for ((date, metric_type, unit), (value, source)) in daily_max {
        records.push(ProviderRecord {
            provider: "apple_health".into(),
            external_id: format!("apple_health:{date}:{metric_type}"),
            date,
            metric_type,
            numeric_value: value,
            unit,
            activity_type: None,
            source_label: Some(source),
            metadata_json: None,
        });
    }
    for (date, (value, source)) in sleep_max {
        records.push(ProviderRecord {
            provider: "apple_health".into(),
            external_id: format!("apple_health:{date}:sleep_minutes"),
            date,
            metric_type: "sleep_minutes".into(),
            numeric_value: value,
            unit: "min".into(),
            activity_type: None,
            source_label: Some(source),
            metadata_json: None,
        });
    }
    for ((date, activity), (minutes, count)) in workout_totals {
        records.push(ProviderRecord {
            provider: "apple_health".into(),
            external_id: format!("apple_health:{date}:workout_minutes:{activity}"),
            date: date.clone(),
            metric_type: "workout_minutes".into(),
            numeric_value: minutes,
            unit: "min".into(),
            activity_type: Some(activity.clone()),
            source_label: Some("Apple Health".into()),
            metadata_json: None,
        });
        records.push(ProviderRecord {
            provider: "apple_health".into(),
            external_id: format!("apple_health:{date}:workout_count:{activity}"),
            date,
            metric_type: "workout_count".into(),
            numeric_value: count,
            unit: "workout".into(),
            activity_type: Some(activity),
            source_label: Some("Apple Health".into()),
            metadata_json: None,
        });
    }

    let date_from = records.iter().map(|record| record.date.clone()).min();
    let date_to = records.iter().map(|record| record.date.clone()).max();
    let warnings = if raw_count == 0 {
        vec!["No supported Apple Health records were found.".into()]
    } else {
        Vec::new()
    };
    Ok(ImportPayload {
        source: "apple_health".into(),
        imported_count: records.len(),
        records,
        date_from,
        date_to,
        warnings,
    })
}

fn parse_csv(path: &Path) -> Result<ImportPayload, String> {
    #[derive(Deserialize)]
    struct Row {
        date: String,
        metric_type: String,
        value: f64,
        unit: String,
        external_id: Option<String>,
        activity_type: Option<String>,
        source_label: Option<String>,
    }
    let mut reader =
        csv::Reader::from_path(path).map_err(|error| format!("Could not open CSV: {error}"))?;
    let mut records = Vec::new();
    for (index, row) in reader.deserialize::<Row>().enumerate() {
        let row = row.map_err(|error| format!("CSV row {}: {error}", index + 2))?;
        if NaiveDate::parse_from_str(&row.date, "%Y-%m-%d").is_err() {
            return Err(format!("CSV row {} has an invalid date.", index + 2));
        }
        records.push(ProviderRecord {
            provider: "csv".into(),
            external_id: row
                .external_id
                .unwrap_or_else(|| format!("csv:{}:{}:{index}", row.date, row.metric_type)),
            date: row.date,
            metric_type: row.metric_type,
            numeric_value: row.value,
            unit: row.unit,
            activity_type: row.activity_type,
            source_label: row.source_label.or_else(|| Some("CSV import".into())),
            metadata_json: None,
        });
    }
    payload_for("csv", records)
}

fn parse_json(path: &Path) -> Result<ImportPayload, String> {
    let file = File::open(path).map_err(|error| format!("Could not open JSON: {error}"))?;
    let mut records: Vec<ProviderRecord> =
        serde_json::from_reader(file).map_err(|error| format!("Invalid JSON: {error}"))?;
    for (index, record) in records.iter_mut().enumerate() {
        record.provider = "json".into();
        if record.external_id.trim().is_empty() {
            record.external_id = format!("json:{}:{}:{index}", record.date, record.metric_type);
        }
    }
    payload_for("json", records)
}

fn payload_for(source: &str, records: Vec<ProviderRecord>) -> Result<ImportPayload, String> {
    let date_from = records.iter().map(|record| record.date.clone()).min();
    let date_to = records.iter().map(|record| record.date.clone()).max();
    Ok(ImportPayload {
        source: source.into(),
        imported_count: records.len(),
        records,
        date_from,
        date_to,
        warnings: Vec::new(),
    })
}

#[tauri::command]
pub fn parse_health_import(path: String) -> Result<ImportPayload, String> {
    let path = Path::new(&path);
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_lowercase();
    match extension.as_str() {
        "xml" => {
            let file = File::open(path).map_err(|error| format!("Could not open XML: {error}"))?;
            parse_apple_xml(BufReader::new(file))
        }
        "zip" => {
            let file = File::open(path).map_err(|error| format!("Could not open ZIP: {error}"))?;
            let mut archive = zip::ZipArchive::new(file)
                .map_err(|error| format!("Could not read ZIP: {error}"))?;
            let index = (0..archive.len())
                .find(|index| {
                    archive
                        .by_index(*index)
                        .map(|file| file.name().ends_with("export.xml"))
                        .unwrap_or(false)
                })
                .ok_or_else(|| "The ZIP does not contain Apple Health export.xml.".to_string())?;
            let file = archive
                .by_index(index)
                .map_err(|error| format!("Could not open export.xml: {error}"))?;
            parse_apple_xml(BufReader::new(file))
        }
        "csv" => parse_csv(path),
        "json" => parse_json(path),
        _ => Err("Choose an Apple Health XML/ZIP, CSV, or JSON file.".into()),
    }
}

fn athlete_label(athlete: Option<StravaAthlete>) -> String {
    let Some(athlete) = athlete else {
        return "Strava athlete".into();
    };
    let full = format!(
        "{} {}",
        athlete.firstname.unwrap_or_default(),
        athlete.lastname.unwrap_or_default()
    )
    .trim()
    .to_string();
    if !full.is_empty() {
        full
    } else {
        athlete.username.unwrap_or_else(|| "Strava athlete".into())
    }
}

fn read_callback(listener: TcpListener, expected_state: String) -> Result<String, String> {
    listener
        .set_nonblocking(false)
        .map_err(|error| error.to_string())?;
    let (mut stream, _) = listener
        .accept()
        .map_err(|error| format!("OAuth callback failed: {error}"))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(15)))
        .map_err(|error| error.to_string())?;
    let mut reader = BufReader::new(
        stream
            .try_clone()
            .map_err(|error| format!("OAuth callback failed: {error}"))?,
    );
    let mut request_line = String::new();
    reader
        .read_line(&mut request_line)
        .map_err(|error| format!("OAuth callback failed: {error}"))?;
    let target = request_line
        .split_whitespace()
        .nth(1)
        .ok_or_else(|| "OAuth callback was malformed.".to_string())?;
    let url = Url::parse(&format!("http://localhost{target}"))
        .map_err(|error| format!("OAuth callback was malformed: {error}"))?;
    let params: HashMap<_, _> = url.query_pairs().into_owned().collect();
    let state = params.get("state").cloned().unwrap_or_default();
    if state != expected_state {
        return Err("Strava OAuth state check failed.".into());
    }
    let code = params.get("code").cloned().ok_or_else(|| {
        params
            .get("error")
            .cloned()
            .unwrap_or_else(|| "Strava did not return a code.".into())
    })?;
    let response = b"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n\r\n<!doctype html><title>GridKin connected</title><body style=\"background:#202427;color:#d7dde1;font:16px system-ui;padding:40px\">Strava is connected. You can close this window and return to GridKin.</body>";
    let _ = stream.write_all(response);
    Ok(code)
}

#[tauri::command]
pub async fn connect_strava(
    client_id: String,
    client_secret: String,
) -> Result<StravaConnectionResult, String> {
    if client_id.trim().is_empty() || client_secret.trim().is_empty() {
        return Err("Enter your Strava client ID and client secret.".into());
    }
    let listener = TcpListener::bind(CALLBACK_ADDRESS)
        .map_err(|error| format!("GridKin could not open its local OAuth callback: {error}"))?;
    let state = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos()
        .to_string();
    let mut authorize =
        Url::parse("https://www.strava.com/oauth/authorize").map_err(|error| error.to_string())?;
    authorize
        .query_pairs_mut()
        .append_pair("client_id", client_id.trim())
        .append_pair("redirect_uri", CALLBACK_URL)
        .append_pair("response_type", "code")
        .append_pair("approval_prompt", "auto")
        .append_pair("scope", "read,activity:read_all")
        .append_pair("state", &state);
    tauri_plugin_opener::open_url(authorize.as_str(), None::<&str>)
        .map_err(|error| format!("Could not open Strava authorization: {error}"))?;

    let code = tauri::async_runtime::spawn_blocking(move || read_callback(listener, state))
        .await
        .map_err(|error| format!("OAuth callback stopped: {error}"))??;
    let token: StravaTokenResponse = reqwest::Client::new()
        .post("https://www.strava.com/oauth/token")
        .form(&[
            ("client_id", client_id.trim()),
            ("client_secret", client_secret.trim()),
            ("code", code.as_str()),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .map_err(|error| format!("Could not exchange the Strava code: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Strava rejected the connection: {error}"))?
        .json()
        .await
        .map_err(|error| format!("Strava returned an unreadable token: {error}"))?;
    let label = athlete_label(token.athlete);
    let credentials = StravaCredentials {
        client_id,
        client_secret,
        access_token: token.access_token,
        refresh_token: token.refresh_token,
        expires_at: token.expires_at,
        athlete_label: label.clone(),
    };
    strava_entry()?
        .set_password(
            &serde_json::to_string(&credentials)
                .map_err(|error| format!("Could not serialize Strava credentials: {error}"))?,
        )
        .map_err(|error| format!("Could not save Strava credentials: {error}"))?;
    Ok(StravaConnectionResult {
        athlete_label: label,
    })
}

fn load_strava() -> Result<StravaCredentials, String> {
    let json = strava_entry()?
        .get_password()
        .map_err(|error| match error {
            keyring::Error::NoEntry => "Strava is not connected.".into(),
            other => format!("Could not read Strava credentials: {other}"),
        })?;
    serde_json::from_str(&json)
        .map_err(|error| format!("Stored Strava credentials are invalid: {error}"))
}

async fn refresh_strava(mut credentials: StravaCredentials) -> Result<StravaCredentials, String> {
    let now = Utc::now().timestamp();
    if credentials.expires_at > now + 120 {
        return Ok(credentials);
    }
    let token: StravaTokenResponse = reqwest::Client::new()
        .post("https://www.strava.com/oauth/token")
        .form(&[
            ("client_id", credentials.client_id.as_str()),
            ("client_secret", credentials.client_secret.as_str()),
            ("refresh_token", credentials.refresh_token.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .await
        .map_err(|error| format!("Could not refresh Strava: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Strava rejected the refresh token: {error}"))?
        .json()
        .await
        .map_err(|error| format!("Strava returned an unreadable token: {error}"))?;
    credentials.access_token = token.access_token;
    credentials.refresh_token = token.refresh_token;
    credentials.expires_at = token.expires_at;
    strava_entry()?
        .set_password(
            &serde_json::to_string(&credentials)
                .map_err(|error| format!("Could not serialize Strava credentials: {error}"))?,
        )
        .map_err(|error| format!("Could not update Strava credentials: {error}"))?;
    Ok(credentials)
}

#[tauri::command]
pub async fn sync_strava(from: String, to: String) -> Result<ImportPayload, String> {
    let credentials = refresh_strava(load_strava()?).await?;
    let from_ts = format!("{from}T00:00:00Z")
        .parse::<DateTime<Utc>>()
        .map_err(|error| format!("Invalid sync start date: {error}"))?
        .timestamp();
    let to_ts = format!("{to}T23:59:59Z")
        .parse::<DateTime<Utc>>()
        .map_err(|error| format!("Invalid sync end date: {error}"))?
        .timestamp();
    let client = reqwest::Client::new();
    let mut activities = Vec::new();
    for page in 1..=10 {
        let batch: Vec<StravaActivity> = client
            .get("https://www.strava.com/api/v3/athlete/activities")
            .bearer_auth(&credentials.access_token)
            .query(&[
                ("after", from_ts.to_string()),
                ("before", to_ts.to_string()),
                ("per_page", "200".into()),
                ("page", page.to_string()),
            ])
            .send()
            .await
            .map_err(|error| format!("Could not sync Strava: {error}"))?
            .error_for_status()
            .map_err(|error| format!("Strava sync failed: {error}"))?
            .json()
            .await
            .map_err(|error| format!("Strava returned unreadable activities: {error}"))?;
        let count = batch.len();
        activities.extend(batch);
        if count < 200 {
            break;
        }
    }

    let mut records = Vec::new();
    for activity in activities {
        let date = activity
            .start_date_local
            .get(0..10)
            .unwrap_or_default()
            .to_string();
        let activity_label = activity.activity_type.clone();
        let metadata = serde_json::json!({
            "name": activity.name,
            "movingMinutes": activity.moving_time as f64 / 60.0
        })
        .to_string();
        records.push(ProviderRecord {
            provider: "strava".into(),
            external_id: format!("strava:{}:workout_minutes", activity.id),
            date: date.clone(),
            metric_type: "workout_minutes".into(),
            numeric_value: activity.elapsed_time as f64 / 60.0,
            unit: "min".into(),
            activity_type: Some(activity_label.clone()),
            source_label: Some("Strava".into()),
            metadata_json: Some(metadata.clone()),
        });
        records.push(ProviderRecord {
            provider: "strava".into(),
            external_id: format!("strava:{}:workout_count", activity.id),
            date: date.clone(),
            metric_type: "workout_count".into(),
            numeric_value: 1.0,
            unit: "workout".into(),
            activity_type: Some(activity_label.clone()),
            source_label: Some("Strava".into()),
            metadata_json: Some(metadata.clone()),
        });
        if activity.distance > 0.0 {
            records.push(ProviderRecord {
                provider: "strava".into(),
                external_id: format!("strava:{}:distance", activity.id),
                date,
                metric_type: "distance".into(),
                numeric_value: activity.distance / 1000.0,
                unit: "km".into(),
                activity_type: Some(activity_label),
                source_label: Some("Strava".into()),
                metadata_json: Some(metadata),
            });
        }
    }
    payload_for("strava", records)
}

#[tauri::command]
pub fn has_strava_connection() -> Result<bool, String> {
    match strava_entry()?.get_password() {
        Ok(value) => Ok(!value.trim().is_empty()),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(error) => Err(format!("Could not read Strava credentials: {error}")),
    }
}

#[tauri::command]
pub fn disconnect_strava() -> Result<(), String> {
    match strava_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not remove Strava credentials: {error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn apple_import_uses_largest_overlapping_step_source() {
        let xml = r#"
          <HealthData>
            <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone"
              unit="count" startDate="2026-07-27 08:00:00 -0700"
              endDate="2026-07-27 09:00:00 -0700" value="3000"/>
            <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Apple Watch"
              unit="count" startDate="2026-07-27 08:00:00 -0700"
              endDate="2026-07-27 09:00:00 -0700" value="5000"/>
          </HealthData>
        "#;
        let result = parse_apple_xml(Cursor::new(xml)).expect("valid export");
        let steps = result
            .records
            .iter()
            .find(|record| record.metric_type == "steps")
            .expect("steps");
        assert_eq!(steps.numeric_value, 5000.0);
        assert_eq!(steps.source_label.as_deref(), Some("Apple Watch"));
    }

    #[test]
    fn apple_import_extracts_workout_minutes() {
        let xml = r#"
          <HealthData>
            <Workout workoutActivityType="HKWorkoutActivityTypeRunning"
              duration="45" durationUnit="min"
              startDate="2026-07-27 08:00:00 -0700"
              endDate="2026-07-27 08:45:00 -0700"/>
          </HealthData>
        "#;
        let result = parse_apple_xml(Cursor::new(xml)).expect("valid export");
        let workout = result
            .records
            .iter()
            .find(|record| record.metric_type == "workout_minutes")
            .expect("workout");
        assert_eq!(workout.numeric_value, 45.0);
        assert_eq!(workout.activity_type.as_deref(), Some("Run"));
    }
}
