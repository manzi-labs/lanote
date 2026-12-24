use tauri::Manager;

mod sync;
mod vault;
#[cfg(desktop)]
mod watch;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // In mobile dev builds Tauri loads the page through reqwest, and iroh's
    // features leave reqwest without a default crypto provider.
    #[cfg(all(dev, mobile))]
    let _ = rustls::crypto::ring::default_provider().install_default();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .manage(vault::Storage::default());
    #[cfg(desktop)]
    let builder = builder.manage(watch::Watch::default());
    builder
        .setup(|app| {
            app.manage(sync::open(app.handle()).map_err(|e| e.to_string())?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            vault::vault,
            vault::pick_directory,
            #[cfg(desktop)]
            watch::watch,
            sync::sync_start,
            sync::sync_devices,
            sync::sync_send,
            sync::device_rename,
            sync::device_remove,
            sync::pair_show,
            sync::pair_enter,
            sync::pair_confirm,
            sync::pair_cancel,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                tauri::async_runtime::block_on(sync::leave(&app.state()));
            }
        });
}
