use keyring::Entry;
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::Manager;

mod integrations;

const CREDENTIAL_SERVICE: &str = "com.artmoreno.gridkin";
const CREDENTIAL_ACCOUNT: &str = "github-token";

fn token_entry() -> Result<Entry, String> {
    Entry::new(CREDENTIAL_SERVICE, CREDENTIAL_ACCOUNT).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_github_token(token: String) -> Result<(), String> {
    let token = token.trim();
    if token.is_empty() {
        return Err("GitHub token cannot be empty.".into());
    }
    token_entry()?
        .set_password(token)
        .map_err(|error| format!("Could not save the GitHub token: {error}"))
}

#[tauri::command]
fn has_github_token() -> Result<bool, String> {
    match token_entry()?.get_password() {
        Ok(token) => Ok(!token.trim().is_empty()),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(error) => Err(format!(
            "Could not read Windows Credential Manager: {error}"
        )),
    }
}

#[tauri::command]
fn delete_github_token() -> Result<(), String> {
    match token_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not remove the GitHub token: {error}")),
    }
}

#[derive(Debug, Deserialize)]
struct GraphQlResponse {
    data: Option<GraphQlData>,
    errors: Option<Vec<GraphQlError>>,
}

#[derive(Debug, Deserialize)]
struct GraphQlError {
    message: String,
}

#[derive(Debug, Deserialize)]
struct GraphQlData {
    user: Option<GraphQlUser>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GraphQlUser {
    login: String,
    contributions_collection: ContributionsCollection,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContributionsCollection {
    contribution_calendar: ContributionCalendar,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContributionCalendar {
    total_contributions: i64,
    weeks: Vec<ContributionWeek>,
}

#[derive(Debug, Deserialize)]
struct ContributionWeek {
    #[serde(rename = "contributionDays")]
    contribution_days: Vec<ContributionDay>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ContributionDay {
    date: String,
    contribution_count: i64,
    contribution_level: String,
    color: String,
    weekday: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct GithubSyncPayload {
    login: String,
    total_contributions: i64,
    days: Vec<ContributionDay>,
}

#[tauri::command]
async fn sync_github_contributions(
    login: String,
    from: String,
    to: String,
) -> Result<GithubSyncPayload, String> {
    let token = token_entry()?.get_password().map_err(|error| match error {
        keyring::Error::NoEntry => "Connect GitHub in Settings before syncing.".to_string(),
        other => format!("Could not read the GitHub token: {other}"),
    })?;

    let query = r#"
      query GridKinContributions($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          login
          contributionsCollection(from: $from, to: $to) {
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  date
                  contributionCount
                  contributionLevel
                  color
                  weekday
                }
              }
            }
          }
        }
      }
    "#;

    let body = json!({
        "query": query,
        "variables": {
            "login": login.trim(),
            "from": format!("{from}T00:00:00Z"),
            "to": format!("{to}T23:59:59Z")
        }
    });

    let response = reqwest::Client::new()
        .post("https://api.github.com/graphql")
        .header("User-Agent", "GridKin/0.3")
        .bearer_auth(token)
        .json(&body)
        .send()
        .await
        .map_err(|error| format!("Could not reach GitHub: {error}"))?;

    if response.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("GitHub rejected the token. Update it in Settings.".into());
    }
    if !response.status().is_success() {
        return Err(format!("GitHub returned HTTP {}.", response.status()));
    }

    let payload: GraphQlResponse = response
        .json()
        .await
        .map_err(|error| format!("GitHub returned an unreadable response: {error}"))?;

    if let Some(errors) = payload.errors {
        return Err(errors
            .into_iter()
            .map(|error| error.message)
            .collect::<Vec<_>>()
            .join("; "));
    }

    let user = payload
        .data
        .and_then(|data| data.user)
        .ok_or_else(|| "GitHub user was not found.".to_string())?;
    let calendar = user.contributions_collection.contribution_calendar;
    let days = calendar
        .weeks
        .into_iter()
        .flat_map(|week| week.contribution_days)
        .collect();

    Ok(GithubSyncPayload {
        login: user.login,
        total_contributions: calendar.total_contributions,
        days,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::default().build());

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    builder
        .invoke_handler(tauri::generate_handler![
            save_github_token,
            has_github_token,
            delete_github_token,
            sync_github_contributions,
            integrations::parse_health_import,
            integrations::connect_strava,
            integrations::sync_strava,
            integrations::has_strava_connection,
            integrations::disconnect_strava
        ])
        .run(tauri::generate_context!())
        .expect("error while running GridKin");
}
