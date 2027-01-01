use reqwest::blocking::Client;
use serde::Serialize;
use std::time::Duration;
use tauri::command;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    current_version: String,
    latest_version: String,
    release_url: String,
    update_available: bool,
}

#[command]
pub async fn check_for_updates() -> Result<UpdateCheck, String> {
    tauri::async_runtime::spawn_blocking(check_for_updates_sync)
        .await
        .map_err(|error| format!("The update check worker failed: {error}"))?
}

fn check_for_updates_sync() -> Result<UpdateCheck, String> {
    const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
    const RELEASE_URL: &str = "https://github.com/abrarishere/Cheslyze/releases/latest";

    let client = Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent(concat!("Cheslyze/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|error| format!("Could not configure the update checker: {error}"))?;
    let response = client
        .get(RELEASE_URL)
        .send()
        .map_err(|error| format!("Could not check for Cheslyze updates: {error}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "GitHub returned HTTP {} while checking for updates.",
            response.status()
        ));
    }
    if response.url().scheme() != "https" || response.url().host_str() != Some("github.com") {
        return Err("GitHub redirected the update check to an insecure URL.".to_owned());
    }
    let latest_version = response
        .url()
        .path()
        .strip_prefix("/abrarishere/Cheslyze/releases/tag/")
        .filter(|tag| !tag.is_empty() && !tag.contains('/'))
        .ok_or_else(|| "GitHub did not redirect to a published release.".to_owned())?
        .trim_start_matches('v')
        .to_owned();
    let current = version_tuple(CURRENT_VERSION)?;
    let latest = version_tuple(&latest_version)?;

    Ok(UpdateCheck {
        current_version: CURRENT_VERSION.to_owned(),
        latest_version,
        release_url: RELEASE_URL.to_owned(),
        update_available: latest > current,
    })
}

fn version_tuple(version: &str) -> Result<(u64, u64, u64), String> {
    let core = version.split(['-', '+']).next().unwrap_or_default();
    let mut parts = core.split('.');
    let major = parts
        .next()
        .and_then(|part| part.parse().ok())
        .ok_or_else(|| format!("Could not compare version \"{version}\"."))?;
    let minor = parts
        .next()
        .and_then(|part| part.parse().ok())
        .ok_or_else(|| format!("Could not compare version \"{version}\"."))?;
    let patch = parts
        .next()
        .and_then(|part| part.parse().ok())
        .ok_or_else(|| format!("Could not compare version \"{version}\"."))?;
    if parts.next().is_some() {
        return Err(format!("Could not compare version \"{version}\"."));
    }
    Ok((major, minor, patch))
}
