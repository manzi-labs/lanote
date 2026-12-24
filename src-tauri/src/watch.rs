//! Tells the window when files in the open vault change outside Lanote.

use crate::vault;
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use std::{path::Path, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;
use uuid::Uuid;

#[derive(Default)]
pub struct Watch(Mutex<Option<RecommendedWatcher>>);

/// Reading a file isn't a change, and neither are Lanote's own data and temporary files.
fn relevant(root: &Path, event: &notify::Event) -> bool {
    !event.kind.is_access()
        && event.paths.iter().any(|path| {
            path.strip_prefix(root).is_ok_and(|inside| {
                !inside
                    .iter()
                    .any(|part| part.to_string_lossy().starts_with(".lanote"))
            })
        })
}

/// Watch one vault, or none. Replaces the previous watcher.
#[tauri::command]
pub async fn watch(
    app: AppHandle,
    state: tauri::State<'_, Watch>,
    id: Option<Uuid>,
) -> Result<(), String> {
    let next = match id {
        None => None,
        Some(id) => {
            let root = vault::location(&app, id).map_err(|e| e.to_string())?;
            let (tx, mut rx) = mpsc::channel::<()>(1);
            let filter = root.clone();
            let mut watcher =
                notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                    if event.map_or(true, |e| relevant(&filter, &e)) {
                        let _ = tx.try_send(()); // full: a notice is already waiting
                    }
                })
                .map_err(|e| e.to_string())?;
            watcher
                .watch(&root, RecursiveMode::Recursive)
                .map_err(|e| e.to_string())?;
            // Ends when the watcher, and with it the sender, is dropped.
            tokio::spawn(async move {
                while rx.recv().await.is_some() {
                    tokio::time::sleep(Duration::from_millis(250)).await;
                    while rx.try_recv().is_ok() {}
                    let _ = app.emit("vault-changed", id);
                }
            });
            Some(watcher)
        }
    };
    *state.0.lock().map_err(|e| e.to_string())? = next;
    Ok(())
}
