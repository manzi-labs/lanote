use base64::{Engine, prelude::BASE64_STANDARD as BASE64};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::UNIX_EPOCH,
};
use tauri::Manager;
use uuid::Uuid;

type Result<T> = io::Result<T>;
fn invalid(message: &str) -> io::Error {
    io::Error::other(message)
}

#[derive(Clone, Serialize, Deserialize)]
struct Vault {
    id: Uuid,
    path: PathBuf,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Registry {
    vaults: Vec<Vault>,
    last: Option<Uuid>,
    directory: PathBuf,
    reopen: bool,
    restore: bool,
    mobile: bool,
}

#[derive(Default)]
pub struct Storage(Mutex<Option<PathBuf>>);

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum Request {
    List,
    Preferences {
        directory: PathBuf,
        reopen: bool,
        restore: bool,
    },
    Create {
        name: String,
        directory: PathBuf,
    },
    Register {
        path: PathBuf,
    },
    Select {
        id: Uuid,
    },
    RenameVault {
        id: Uuid,
        name: String,
    },
    Files {
        id: Uuid,
        action: Action,
    },
    /// A folder for a vault that lives on another device, with the same ID.
    Join {
        id: Uuid,
        name: String,
    },
    /// Yjs data for a vault, kept outside it so copying the folder doesn't copy
    /// its sync history. Without `data`, reads.
    State {
        id: Uuid,
        key: String,
        data: Option<String>,
    },
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Action {
    Tree,
    Read {
        path: String,
    },
    Save {
        path: String,
        previous: String,
        content: String,
    },
    New {
        path: String,
        folder: bool,
    },
    Import {
        path: String,
        content: String,
    },
    Move {
        path: String,
        directory: String,
    },
    Rename {
        path: String,
        name: String,
    },
    Settings,
    Configure {
        settings: Value,
    },
    Reveal {
        path: String,
    },
    /// The next three apply another device's changes.
    Place {
        path: String,
        content: String,
    },
    Relocate {
        from: String,
        to: String,
    },
    Trash {
        path: String,
    },
}

fn leaf(name: &str) -> Result<()> {
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    if name.is_empty()
        || name.trim() != name
        || name.ends_with('.')
        || name.eq_ignore_ascii_case(".lanote")
        || name
            .chars()
            .any(|c| c.is_control() || "/\\:*?\"<>|".contains(c))
        || matches!(stem.as_str(), "CON" | "NUL" | "PRN" | "AUX")
        || ((stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit())
    {
        return Err(invalid("Choose a valid file or folder name."));
    }
    Ok(())
}
fn markdown(path: &Path) -> bool {
    path.extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("md"))
}
fn no_link(path: &Path) -> Result<()> {
    match fs::symlink_metadata(path) {
        Ok(m) if m.is_symlink() => Err(invalid("Links are not supported.")),
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}
fn resolve(root: &Path, relative: &str) -> Result<PathBuf> {
    let mut out = root.to_owned();
    if !relative.is_empty() {
        for part in relative.split('/') {
            leaf(part)?;
            out.push(part);
            no_link(&out)?;
            if out.try_exists()? && !out.canonicalize()?.starts_with(root) {
                return Err(invalid("Path outside vault."));
            }
        }
    }
    Ok(out)
}
fn note(root: &Path, relative: &str) -> Result<PathBuf> {
    let p = resolve(root, relative)?;
    if relative.is_empty() || !markdown(&p) {
        return Err(invalid("Expected a Markdown file."));
    }
    Ok(p)
}
fn rename(source: &Path, target: &Path) -> Result<()> {
    no_link(target)?;
    if target.try_exists()? {
        return Err(invalid("That name is already in use."));
    }
    fs::rename(source, target)
}

// Write a sibling so the final replacement stays on the same filesystem.
fn replace(path: &Path, bytes: &[u8], previous: Option<&str>) -> Result<()> {
    no_link(path)?;
    let tmp = path.with_file_name(format!(".lanote-{}.tmp", Uuid::new_v4()));
    let mut file = fs::File::create_new(&tmp)?;
    let result = (|| {
        if let Ok(m) = fs::metadata(path) {
            if m.permissions().readonly() {
                return Err(invalid("File is read-only."));
            }
            file.set_permissions(m.permissions())?;
        }
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        if let Some(old) = previous
            && fs::read_to_string(path)? != old
        {
            return Err(invalid(
                "File changed outside Lanote. Copy your edits, then reload the disk version.",
            ));
        }
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(tmp);
    }
    result
}
/// Create the folders above `path`, which `resolve` has already checked.
fn make_parents(path: &Path) -> Result<()> {
    path.parent().map_or(Ok(()), fs::create_dir_all)
}
fn write_json(path: &Path, value: &impl Serialize) -> Result<()> {
    replace(path, &serde_json::to_vec_pretty(value)?, None)
}
fn metadata(root: &Path) -> Result<PathBuf> {
    let dir = root.join(".lanote");
    no_link(&dir)?;
    let path = dir.join("vault.json");
    no_link(&path)?;
    Ok(path)
}
fn identity(path: &Path) -> Result<Uuid> {
    #[derive(Deserialize)]
    struct Identity {
        id: Uuid,
    }
    Ok(serde_json::from_slice::<Identity>(&fs::read(metadata(path)?)?)?.id)
}
impl Vault {
    fn verify(&self) -> Result<()> {
        if self.path.canonicalize()? != self.path || identity(&self.path)? != self.id {
            return Err(invalid(
                "Vault moved or replaced. Use Open folder as vault to reopen a moved folder.",
            ));
        }
        Ok(())
    }
}

fn scan(root: &Path, prefix: &str, entries: &mut Vec<Value>) -> Result<()> {
    for item in fs::read_dir(root)? {
        let item = item?;
        let Some(name) = item.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if leaf(&name).is_err() {
            continue;
        }
        let ty = item.file_type()?;
        let folder = ty.is_dir();
        if !folder && !(ty.is_file() && markdown(&item.path())) {
            continue;
        }
        let path = format!("{prefix}{name}");
        let m = item.metadata()?;
        let stamp = |time: Result<std::time::SystemTime>| {
            time.ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0)
        };
        entries.push(json!({"path":path,"folder":folder,"modified":stamp(m.modified()),"created":stamp(m.created())}));
        if folder {
            scan(&item.path(), &format!("{path}/"), entries)?
        }
    }
    Ok(())
}

fn create(target: &Path, content: &str) -> Result<()> {
    let mut output = fs::File::create_new(target)?;
    if let Err(error) = output
        .write_all(content.as_bytes())
        .and_then(|_| output.sync_all())
    {
        drop(output);
        let _ = fs::remove_file(target);
        return Err(error);
    }
    Ok(())
}

fn state(data: &Path, id: Uuid, key: &str, value: Option<String>) -> Result<Value> {
    // The key becomes a file name: allow only "index" and note IDs.
    let name = if key == "index" {
        key.to_owned()
    } else {
        Uuid::parse_str(key)
            .map_err(|_| invalid("Unknown sync key."))?
            .to_string()
    };
    let dir = data.join("sync").join(id.to_string());
    let path = dir.join(name + ".bin");
    match value {
        Some(text) => {
            let bytes = BASE64.decode(text).map_err(io::Error::other)?;
            fs::create_dir_all(&dir)?;
            replace(&path, &bytes, None)?;
            Ok(Value::Null)
        }
        None => match fs::read(&path) {
            Ok(bytes) => Ok(Value::String(BASE64.encode(bytes))),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Value::Null),
            Err(e) => Err(e),
        },
    }
}

fn files(root: &Path, action: Action) -> Result<Value> {
    let config = root.join(".lanote/settings.json");
    match action {
        Action::Tree => {
            let mut entries = Vec::new();
            scan(root, "", &mut entries)?;
            return Ok(Value::Array(entries));
        }
        Action::Settings => {
            no_link(&config)?;
            return if config.try_exists()? {
                Ok(serde_json::from_slice(&fs::read(config)?)?)
            } else {
                Ok(json!({}))
            };
        }
        Action::Configure { settings } => write_json(&config, &settings)?,
        Action::Read { path } => return Ok(Value::String(fs::read_to_string(note(root, &path)?)?)),
        Action::Save {
            path,
            previous,
            content,
        } => replace(&note(root, &path)?, content.as_bytes(), Some(&previous))?,
        Action::New { path, folder } => {
            if folder {
                fs::create_dir(resolve(root, &path)?)?
            } else {
                fs::File::create_new(note(root, &path)?)?;
            }
        }
        Action::Import { path, content } => create(&note(root, &path)?, &content)?,
        Action::Place { path, content } => {
            let target = note(root, &path)?;
            make_parents(&target)?;
            create(&target, &content)?;
        }
        Action::Relocate { from, to } => {
            let source = note(root, &from)?;
            let target = note(root, &to)?;
            if !source.is_file() {
                return Err(invalid("Expected a Markdown file."));
            }
            make_parents(&target)?;
            rename(&source, &target)?;
            // Drop folders this emptied. remove_dir refuses any that still hold something.
            for dir in source.ancestors().skip(1).take_while(|d| *d != root) {
                if fs::remove_dir(dir).is_err() {
                    break;
                }
            }
        }
        Action::Trash { path } => {
            let source = resolve(root, &path)?;
            if path.is_empty() || !source.try_exists()? {
                return Err(invalid("Choose a note or folder to delete."));
            }
            let trash = root.join(".lanote/trash");
            no_link(&root.join(".lanote"))?;
            no_link(&trash)?;
            fs::create_dir_all(&trash)?;
            let time = std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |d| d.as_millis());
            let name = source
                .file_name()
                .ok_or_else(|| invalid("Missing filename."))?;
            // A folder per deletion keeps the original name and never collides.
            let slot = trash.join(format!("{time}-{}", Uuid::new_v4()));
            fs::create_dir(&slot)?;
            fs::rename(&source, slot.join(name))?;
        }
        Action::Move { path, directory } => {
            let source = note(root, &path)?;
            let dir = resolve(root, &directory)?;
            if !source.is_file() || !dir.is_dir() {
                return Err(invalid("Choose a Markdown file and a destination folder."));
            }
            let name = source
                .file_name()
                .ok_or_else(|| invalid("Missing filename."))?;
            rename(&source, &dir.join(name))?;
        }
        Action::Rename { path, name } => {
            leaf(&name)?;
            if path.is_empty() {
                return Err(invalid("Use Manage vaults."));
            }
            let source = resolve(root, &path)?;
            let target = source.with_file_name(name);
            if !source.is_dir() && !(markdown(&source) && markdown(&target)) {
                return Err(invalid("Expected Markdown."));
            }
            rename(&source, &target)?
        }
        Action::Reveal { path } => {
            #[cfg(desktop)]
            tauri_plugin_opener::reveal_item_in_dir(resolve(root, &path)?)
                .map_err(|e| invalid(&e.to_string()))?;
            #[cfg(mobile)]
            let _ = path;
        }
    }
    Ok(Value::Null)
}

impl Registry {
    fn get(&self, id: Uuid) -> Result<&Vault> {
        self.vaults
            .iter()
            .find(|v| v.id == id)
            .ok_or_else(|| invalid("Unknown vault."))
    }
    fn check_root(&self, path: &Path) -> Result<()> {
        if self
            .vaults
            .iter()
            .any(|v| path.starts_with(&v.path) || v.path.starts_with(path))
            || path
                .ancestors()
                .skip(1)
                .any(|p| p.join(".lanote/vault.json").exists())
        {
            return Err(invalid("Choose a separate folder outside existing vaults."));
        }
        Ok(())
    }
    fn join(&mut self, id: Uuid, name: &str) -> Result<()> {
        leaf(name)?;
        if self.get(id).is_ok() {
            return Err(invalid("This device already has that vault."));
        }
        fs::create_dir_all(&self.directory)?;
        let path = self.directory.canonicalize()?.join(name);
        self.check_root(&path)?;
        if path.try_exists()? {
            return Err(invalid(
                "A folder with that name already exists. Rename it, or open it as a vault instead.",
            ));
        }
        fs::create_dir_all(path.join(".lanote"))?;
        write_json(&metadata(&path)?, &json!({"id":id}))?;
        self.register(path)
    }
    fn register(&mut self, path: PathBuf) -> Result<()> {
        if !path.is_dir() {
            return Err(invalid("Folder unavailable."));
        }
        if let Some(v) = self.vaults.iter().find(|v| v.path == path) {
            v.verify()?;
            self.last = Some(v.id);
            return Ok(());
        }
        self.check_root(&path)?;
        let meta = metadata(&path)?;
        let id = if meta.try_exists()? {
            identity(&path)?
        } else {
            let id = Uuid::new_v4();
            fs::create_dir_all(meta.parent().unwrap())?;
            let mut f = fs::File::create_new(meta)?;
            f.write_all(&serde_json::to_vec_pretty(&json!({"id":id}))?)?;
            id
        };
        if let Ok(existing) = self.get(id) {
            // A moved vault can be reopened, but a copy cannot displace the original.
            if existing.path.try_exists()? {
                return Err(invalid(
                    "This vault ID is already registered at another location.",
                ));
            }
            self.vaults.retain(|v| v.id != id);
        }
        self.vaults.insert(0, Vault { id, path });
        self.last = Some(id);
        Ok(())
    }
}

fn run(app: &tauri::AppHandle, selected: Option<&Path>, request: Request) -> Result<Value> {
    let data = app.path().app_data_dir().map_err(io::Error::other)?;
    fs::create_dir_all(&data)?;
    let registry = data.join("vaults.json");
    let mut r: Registry = if registry.try_exists()? {
        serde_json::from_slice(&fs::read(&registry)?)?
    } else {
        let directory = if cfg!(mobile) {
            data.join("Vaults")
        } else {
            app.path().document_dir().unwrap_or(data).join("Lanote")
        };
        Registry {
            directory,
            restore: true,
            reopen: true,
            last: None,
            vaults: vec![],
            mobile: cfg!(mobile),
        }
    };
    let chosen = |p: &Path| {
        if Some(p) == selected {
            Ok(())
        } else {
            Err(invalid("Select the folder again."))
        }
    };
    match request {
        Request::List => return Ok(json!(r)),
        Request::Preferences {
            directory,
            reopen,
            restore,
        } => {
            if directory != r.directory {
                chosen(&directory)?
            }
            r.directory = directory;
            r.reopen = reopen;
            r.restore = restore;
        }
        Request::Create { name, directory } => {
            leaf(&name)?;
            if directory != r.directory {
                chosen(&directory)?
            }
            fs::create_dir_all(&directory)?;
            let path = directory.canonicalize()?.join(name);
            r.check_root(&path)?;
            fs::create_dir(&path)?;
            r.register(path.canonicalize()?)?;
        }
        Request::Register { path } => {
            chosen(&path)?;
            r.register(path.canonicalize()?)?;
        }
        Request::Select { id } => {
            r.get(id)?.verify()?;
            r.last = Some(id);
            r.vaults.sort_by_key(|v| v.id != id);
        }
        Request::Join { id, name } => r.join(id, &name)?,
        Request::State { id, key, data } => {
            r.get(id)?;
            return state(
                &app.path().app_data_dir().map_err(io::Error::other)?,
                id,
                &key,
                data,
            );
        }
        Request::RenameVault { id, name } => {
            leaf(&name)?;
            let v = r.get(id)?;
            v.verify()?;
            if v.path.parent().is_none() {
                return Err(invalid("Cannot rename a filesystem root."));
            }
            let target = v.path.with_file_name(name);
            rename(&v.path, &target)?;
            r.vaults.iter_mut().find(|v| v.id == id).unwrap().path = target;
        }
        Request::Files { id, action } => {
            let v = r.get(id)?;
            v.verify()?;
            return files(&v.path, action);
        }
    }
    write_json(&registry, &r)?;
    Ok(json!(r))
}

/// The folder of a registered vault, for the file watcher.
#[cfg(desktop)]
pub fn location(app: &tauri::AppHandle, id: Uuid) -> Result<PathBuf> {
    let data = app.path().app_data_dir().map_err(io::Error::other)?;
    let r: Registry = serde_json::from_slice(&fs::read(data.join("vaults.json"))?)?;
    let v = r.get(id)?;
    v.verify()?;
    Ok(v.path.clone())
}

#[tauri::command]
pub async fn vault(
    app: tauri::AppHandle,
    storage: tauri::State<'_, Storage>,
    request: Request,
) -> std::result::Result<Value, String> {
    let guard = storage.0.lock().map_err(|e| e.to_string())?;
    run(&app, guard.as_deref(), request).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pick_directory(
    window: tauri::WebviewWindow,
    storage: tauri::State<'_, Storage>,
) -> std::result::Result<Option<PathBuf>, String> {
    #[cfg(target_os = "linux")]
    let selection = {
        use gtk::prelude::*;
        let parent = window.gtk_window().map_err(|e| e.to_string())?;
        let dialog = gtk::FileChooserNative::new(
            Some("Choose folder"),
            Some(&parent),
            gtk::FileChooserAction::SelectFolder,
            Some("Choose"),
            Some("Cancel"),
        );
        if dialog.run() == gtk::ResponseType::Accept {
            dialog.filename()
        } else {
            None
        }
    };
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    let selection = {
        let _ = window;
        #[cfg(target_os = "macos")]
        let output = std::process::Command::new("/usr/bin/osascript")
            .args([
                "-e",
                "try",
                "-e",
                "return POSIX path of (choose folder)",
                "-e",
                "on error number -128",
                "-e",
                "return \"\"",
                "-e",
                "end try",
            ])
            .output();
        #[cfg(target_os = "windows")]
        let output = {
            use std::os::windows::process::CommandExt;
            std::process::Command::new("powershell.exe").creation_flags(0x08000000).args(["-NoProfile","-STA","-Command","Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; if ($d.ShowDialog() -eq 'OK') { [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::Write($d.SelectedPath) }"]).output()
        };
        let out = output.map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err("Could not open the folder picker.".into());
        }
        let path = String::from_utf8(out.stdout).map_err(|e| e.to_string())?;
        let path = path.trim_end_matches(['\r', '\n']);
        (!path.is_empty()).then(|| PathBuf::from(path))
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    let selection = {
        let _ = window;
        None::<PathBuf>
    };
    if selection.is_some() {
        *storage.0.lock().map_err(|e| e.to_string())? = selection.clone()
    }
    Ok(selection)
}

#[cfg(test)]
mod tests {
    use super::*;
    struct Fixture(PathBuf);
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn setup() -> (Fixture, Registry) {
        let path = std::env::temp_dir().join(Uuid::new_v4().to_string());
        fs::create_dir(&path).unwrap();
        let directory = path.canonicalize().unwrap();
        (
            Fixture(directory.clone()),
            Registry {
                vaults: vec![],
                last: None,
                directory,
                reopen: true,
                restore: true,
                mobile: false,
            },
        )
    }
    #[test]
    fn separate_vaults_keep_identity_after_move() {
        let (tmp, mut r) = setup();
        let a = tmp.0.join("A");
        let b = tmp.0.join("B");
        fs::create_dir_all(a.join("inner")).unwrap();
        fs::create_dir(&b).unwrap();
        fs::write(a.join("old.md"), "original").unwrap();
        r.register(a.clone()).unwrap();
        let id = r.last.unwrap();
        assert!(r.register(a.join("inner")).is_err());
        r.register(b).unwrap();
        assert_ne!(r.last, Some(id));
        let copy = tmp.0.join("copy");
        fs::create_dir_all(copy.join(".lanote")).unwrap();
        fs::copy(metadata(&a).unwrap(), metadata(&copy).unwrap()).unwrap();
        assert!(r.register(copy).is_err());
        assert_eq!(r.get(id).unwrap().path, a);
        let moved = tmp.0.join("moved");
        rename(&a, &moved).unwrap();
        assert!(r.get(id).unwrap().verify().is_err());
        r.register(moved.clone()).unwrap();
        r.get(id).unwrap().verify().unwrap();
        assert_eq!(
            fs::read_to_string(moved.join("old.md")).unwrap(),
            "original"
        );
        assert_eq!(r.vaults.len(), 2);
    }
    #[test]
    fn file_commands_preserve_external_changes() {
        let (tmp, mut r) = setup();
        let root = &tmp.0;
        r.register(root.clone()).unwrap();
        let call = |action| files(root, action);
        call(Action::New {
            path: "Notes".into(),
            folder: true,
        })
        .unwrap();
        let new = || {
            call(Action::New {
                path: "Notes/Ω.md".into(),
                folder: false,
            })
        };
        new().unwrap();
        assert!(new().is_err());
        let save = |old: &str| {
            call(Action::Save {
                path: "Notes/Ω.md".into(),
                previous: old.into(),
                content: "# Title".into(),
            })
        };
        save("").unwrap();
        fs::write(root.join("Notes/Ω.md"), "outside").unwrap();
        assert!(save("# Title").is_err());
        call(Action::Rename {
            path: "Notes".into(),
            name: "Work".into(),
        })
        .unwrap();
        assert_eq!(
            call(Action::Read {
                path: "Work/Ω.md".into()
            })
            .unwrap(),
            "outside"
        );
        assert_eq!(call(Action::Tree).unwrap().as_array().unwrap().len(), 2);
        call(Action::Configure {
            settings: json!({"hidden":true}),
        })
        .unwrap();
        assert_eq!(call(Action::Settings).unwrap()["hidden"], true);
        assert_eq!(fs::read_dir(root.join("Work")).unwrap().count(), 1);
    }
    #[test]
    fn invalid_names_and_paths_are_rejected() {
        let (tmp, _) = setup();
        for path in [
            "../bad.md",
            "/tmp/file.md",
            "a//b",
            "a/./x",
            "C:\\x",
            ".lanote/settings.json",
            "NUL.md",
            "folder/..",
            "a*.md",
        ] {
            assert!(resolve(&tmp.0, path).is_err(), "{path}");
        }
        assert!(note(&tmp.0, "settings.json").is_err());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(tmp.0.parent().unwrap(), tmp.0.join("escape")).unwrap();
            assert!(resolve(&tmp.0, "escape/test.md").is_err());
        }
    }
    #[test]
    fn imports_and_moves_preserve_names_and_existing_content() {
        let (tmp, _) = setup();
        let root = &tmp.0;
        fs::create_dir(root.join("Work")).unwrap();
        let import = |path: &str, content: &str| {
            files(
                root,
                Action::Import {
                    path: path.into(),
                    content: content.into(),
                },
            )
        };
        let move_to = |directory: &str| {
            files(
                root,
                Action::Move {
                    path: "Idea.md".into(),
                    directory: directory.into(),
                },
            )
        };
        import("Idea.md", "# First\r\n").unwrap();
        assert!(import("Idea.md", "duplicate").is_err());
        assert!(import("../Idea.md", "outside").is_err());
        assert!(import("other.txt", "text").is_err());
        assert!(move_to("..").is_err());
        move_to("Work").unwrap();
        assert!(!root.join("Idea.md").exists());
        import("Idea.md", "second").unwrap();
        assert!(move_to("Work").is_err());
        assert_eq!(
            fs::read_to_string(root.join("Work/Idea.md")).unwrap(),
            "# First\r\n"
        );
        assert_eq!(fs::read_to_string(root.join("Idea.md")).unwrap(), "second");
    }
    #[test]
    fn changes_from_other_devices_stay_inside_the_vault() {
        let (tmp, mut r) = setup();
        let id = Uuid::new_v4();
        r.join(id, "Notes").unwrap();
        assert!(r.join(id, "Again").is_err());
        assert!(r.join(Uuid::new_v4(), "Notes").is_err());
        assert!(r.join(Uuid::new_v4(), "../Out").is_err());
        let root = tmp.0.join("Notes");
        assert_eq!(identity(&root).unwrap(), id);
        let place = |path: &str| {
            files(
                &root,
                Action::Place {
                    path: path.into(),
                    content: "text".into(),
                },
            )
        };
        let relocate = |from: &str, to: &str| {
            files(
                &root,
                Action::Relocate {
                    from: from.into(),
                    to: to.into(),
                },
            )
        };
        place("A/B/One.md").unwrap();
        assert!(place("A/B/One.md").is_err());
        for bad in ["../x.md", "/x.md", ".lanote/x.md", "A/x.txt"] {
            assert!(place(bad).is_err(), "{bad}");
            assert!(relocate("A/B/One.md", bad).is_err(), "{bad}");
        }
        place("A/Two.md").unwrap();
        relocate("A/B/One.md", "C/One.md").unwrap();
        assert!(!root.join("A/B").exists());
        assert!(root.join("A/Two.md").exists());
        for path in ["C/One.md", "A"] {
            files(&root, Action::Trash { path: path.into() }).unwrap();
        }
        assert!(files(&root, Action::Trash { path: "".into() }).is_err());
        assert_eq!(fs::read_dir(root.join(".lanote/trash")).unwrap().count(), 2);
        assert_eq!(
            files(&root, Action::Tree)
                .unwrap()
                .as_array()
                .unwrap()
                .len(),
            1
        );
    }
    #[test]
    fn sync_state_round_trips_and_rejects_other_keys() {
        let (tmp, _) = setup();
        let id = Uuid::new_v4();
        let note = Uuid::new_v4().to_string();
        assert_eq!(state(&tmp.0, id, &note, None).unwrap(), Value::Null);
        state(&tmp.0, id, &note, Some("AAEC".into())).unwrap();
        assert_eq!(state(&tmp.0, id, &note, None).unwrap(), "AAEC");
        assert!(state(&tmp.0, id, "../../vaults", Some("AAEC".into())).is_err());
    }
    #[test]
    fn ipc_shape_matches_frontend() {
        let req = json!({"op":"files","id":Uuid::new_v4(),"action":{"kind":"save","path":"a.md","previous":"","content":"Hello"}});
        assert!(matches!(
            serde_json::from_value::<Request>(req).unwrap(),
            Request::Files {
                action: Action::Save { .. },
                ..
            }
        ));
    }
}
