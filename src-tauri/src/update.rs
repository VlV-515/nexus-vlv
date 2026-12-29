//! Finds, downloads and installs new versions of the app from its GitHub releases.
//!
//! Every package must be signed with the key whose public half is in `tauri.conf.json`,
//! and for the version it claims to be. Without that key this module does nothing.

use crate::error::{AppError, Result};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, Runtime, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

const CHECK_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Serialize)]
pub struct Release {
    pub version: String,
    pub notes: String,
}

/// The version found, and its package once it is downloaded.
#[derive(Default)]
pub struct Pending(Mutex<Option<(Update, Option<Vec<u8>>)>>);

/// Only a packaged app with a key can replace itself.
fn available<R: Runtime>(app: &AppHandle<R>) -> bool {
    let has_key = app.config().plugins.0.get("updater").and_then(|u| u["pubkey"].as_str()).is_some_and(|k| !k.is_empty());
    let packaged = std::env::current_exe().is_ok_and(|exe| exe.ancestors().any(|p| p.extension().is_some_and(|e| e == "app")));
    has_key && packaged
}

fn failed(error: Error) -> AppError {
    let code = match error {
        Error::Reqwest(_) | Error::Network(_) | Error::ReleaseNotFound => "update_network",
        Error::Minisign(_) | Error::Base64(_) => "update_signature",
        _ => "update",
    };
    AppError::new(code, error.to_string())
}

/// Newest release, or `None` when this is the newest or there is none for this processor.
#[tauri::command]
pub async fn check_update(app: AppHandle, pending: State<'_, Pending>) -> Result<Option<Release>> {
    if !available(&app) {
        return Err(AppError::new("update_off", ""));
    }
    let updater = app.updater_builder().timeout(CHECK_TIMEOUT).build().map_err(failed)?;
    let mut found = match updater.check().await {
        Ok(found) => found,
        Err(Error::TargetNotFound(_) | Error::TargetsNotFound(_)) => None,
        Err(error) => return Err(failed(error)),
    };
    let release = found.as_ref().map(|u| Release { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() });
    if let Some(update) = &mut found {
        // The limit is for the question, not for a download over a slow connection.
        update.timeout = None;
    }
    let mut pending = pending.0.lock().unwrap();
    // A package already downloaded is still good for the same version.
    if pending.as_ref().map(|(u, _)| &u.version) != found.as_ref().map(|u| &u.version) {
        *pending = found.map(|u| (u, None));
    }
    Ok(release)
}

/// Downloads the version found and verifies its signature. Reports the percentage.
#[tauri::command]
pub async fn download_update(pending: State<'_, Pending>, progress: Channel<u8>) -> Result<()> {
    let update = match &*pending.0.lock().unwrap() {
        Some((_, Some(_))) => return Ok(()),
        Some((update, None)) => update.clone(),
        None => return Err(AppError::new("update", "")),
    };
    let (mut done, mut last) = (0u64, 0u8);
    let bytes = update
        .download(
            |size, total| {
                done += size as u64;
                let percent = total.filter(|t| *t > 0).map_or(0, |t| (done * 100 / t).min(100) as u8);
                if percent != last {
                    last = percent;
                    let _ = progress.send(percent);
                }
            },
            || {},
        )
        .await
        .map_err(failed)?;
    let mut pending = pending.0.lock().unwrap();
    if pending.as_ref().is_some_and(|(u, _)| u.version == update.version) {
        *pending = Some((update, Some(bytes)));
    }
    Ok(())
}

/// Replaces the app and opens the new one. The interface has already asked about unsaved work.
#[tauri::command]
pub async fn install_update(app: AppHandle, pending: State<'_, Pending>) -> Result<()> {
    let ready = match &*pending.0.lock().unwrap() {
        Some((update, Some(bytes))) => (update.clone(), bytes.clone()),
        _ => return Err(AppError::new("update", "")),
    };
    tauri::async_runtime::spawn_blocking(move || ready.0.install(ready.1))
        .await
        .map_err(|e| AppError::new("update", e.to_string()))?
        .map_err(failed)?;
    app.request_restart();
    Ok(())
}
