//! Paired devices and the connections between them.
//!
//! Each device has a permanent key pair. Pairing exchanges public keys once;
//! after that, iroh finds and authenticates devices by key and encrypts the
//! connection. This module only moves opaque messages: merging happens in the
//! window, in src/sync.

use iroh::{
    Endpoint, EndpointAddr, EndpointId, SecretKey,
    endpoint::{Connection, QuicTransportConfig, RecvStream, SendStream, presets},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};
use tokio::{
    sync::{OnceCell, mpsc, oneshot},
    task::AbortHandle,
    time::{sleep, timeout},
};

const SYNC: &[u8] = b"lanote/sync/1";
const PAIR: &[u8] = b"lanote/pair/1";
const MAX_MESSAGE: usize = 64 * 1024 * 1024;
const CODE_LIFETIME: Duration = Duration::from_secs(5 * 60);
const CONFIRM_TIME: Duration = Duration::from_secs(2 * 60);
const FIND_TIME: Duration = Duration::from_secs(if cfg!(test) { 3 } else { 30 });
const MAX_GUESSES: usize = 5;

type Error = Box<dyn std::error::Error + Send + Sync>;
type Result<T> = std::result::Result<T, Error>;

#[derive(Clone, Serialize, Deserialize)]
pub struct Device {
    id: EndpointId,
    name: String,
}
#[derive(Clone, Default, Serialize, Deserialize)]
struct Config {
    /// What other devices call this one.
    name: String,
    devices: Vec<Device>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Event {
    /// `first` is true on exactly one side, which starts comparing notes.
    Linked {
        device: String,
        first: bool,
    },
    Unlinked {
        device: String,
    },
    Message {
        device: String,
        data: String,
    },
    /// The trusted device list changed.
    Devices,
    /// Show the other device's name and wait for `pair_confirm`.
    Confirm {
        name: String,
        check: String,
    },
    Paired {
        name: String,
    },
    PairingFailed {
        message: String,
    },
}
type Listener = Box<dyn Fn(Event) + Send + Sync>;

struct Link {
    connection: Connection,
    outgoing: mpsc::Sender<Vec<u8>>,
}
#[derive(Default)]
struct Pairing {
    task: Option<AbortHandle>,
    answer: Option<oneshot::Sender<bool>>,
}

/// How an endpoint finds others. Tests stay on this machine.
#[derive(Clone)]
enum Network {
    Internet,
    #[cfg(test)]
    Local(iroh::address_lookup::memory::MemoryLookup),
}

pub struct Node {
    dir: PathBuf,
    network: Network,
    config: Mutex<Config>,
    endpoint: OnceCell<Endpoint>,
    links: Mutex<HashMap<EndpointId, Link>>,
    dialers: Mutex<HashMap<EndpointId, AbortHandle>>,
    pairing: Mutex<Pairing>,
    listener: Mutex<Option<Listener>>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// The permanent key, created on first use and readable only by this user.
fn device_key(dir: &Path) -> Result<SecretKey> {
    let path = dir.join("device.key");
    match fs::read(&path) {
        Ok(bytes) => Ok(SecretKey::try_from(bytes.as_slice())?),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            let key = SecretKey::generate();
            let mut options = fs::OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
            let mut file = options.open(path)?;
            file.write_all(&key.to_bytes())?;
            file.sync_all()?;
            Ok(key)
        }
        Err(e) => Err(e.into()),
    }
}

/// A pairing code is 80 random bits. Both sides derive a temporary endpoint
/// from it, so the one typing the code can find the one showing it.
struct Code(String);
impl Code {
    fn generate() -> Self {
        let random = SecretKey::generate().to_bytes();
        Self(data_encoding::BASE32_NOPAD.encode(&random[..10]))
    }
    fn parse(text: &str) -> Result<Self> {
        let code: String = text
            .chars()
            .filter(char::is_ascii_alphanumeric)
            .map(|c| match c.to_ascii_uppercase() {
                // Not in the alphabet, so these can only be misreadings.
                '0' => 'O',
                '1' => 'I',
                '8' => 'B',
                c => c,
            })
            .collect();
        if code.len() != 16 || data_encoding::BASE32_NOPAD.decode(code.as_bytes()).is_err() {
            return Err("That isn't a complete pairing code. It has 16 letters and digits.".into());
        }
        Ok(Self(code))
    }
    fn display(&self) -> String {
        [0, 4, 8, 12].map(|at| &self.0[at..at + 4]).join("-")
    }
    fn derive(&self, purpose: &str) -> [u8; 32] {
        let mut hash = Sha256::new();
        hash.update(format!("lanote pairing v1 {purpose} "));
        hash.update(&self.0);
        hash.finalize().into()
    }
    fn endpoint_key(&self) -> SecretKey {
        SecretKey::from_bytes(&self.derive("endpoint"))
    }
    /// Proves the joining device knows the code. The endpoint's ID alone is public.
    fn proof(&self) -> [u8; 32] {
        self.derive("proof")
    }
}
/// Six digits shown on both screens, so people can see they are pairing the right two.
fn check_digits(a: EndpointId, b: EndpointId) -> String {
    let (first, second) = if a < b { (a, b) } else { (b, a) };
    let mut hash = Sha256::new();
    hash.update(first.as_bytes());
    hash.update(second.as_bytes());
    let hash = hash.finalize();
    let number = u32::from_be_bytes([hash[0], hash[1], hash[2], hash[3]]) % 1_000_000;
    format!("{:03} {:03}", number / 1000, number % 1000)
}

async fn write_frame(send: &mut SendStream, data: &[u8]) -> Result<()> {
    send.write_all(&u32::try_from(data.len())?.to_be_bytes())
        .await?;
    send.write_all(data).await?;
    Ok(())
}
async fn read_frame(recv: &mut RecvStream, limit: usize) -> Result<Vec<u8>> {
    let mut size = [0; 4];
    recv.read_exact(&mut size).await?;
    let size = u32::from_be_bytes(size) as usize;
    if size > limit {
        return Err("Message too large.".into());
    }
    let mut data = vec![0; size];
    recv.read_exact(&mut data).await?;
    Ok(data)
}

fn clean_name(name: &str) -> Result<String> {
    let name: String = name.chars().filter(|c| !c.is_control()).take(60).collect();
    let name = name.trim().to_owned();
    if name.is_empty() {
        return Err("Enter a device name.".into());
    }
    Ok(name)
}

impl Node {
    fn load(dir: PathBuf, network: Network, default_name: String) -> Result<Arc<Self>> {
        fs::create_dir_all(&dir)?;
        let config = match fs::read(dir.join("devices.json")) {
            Ok(bytes) => serde_json::from_slice(&bytes)?,
            Err(e) if e.kind() == io::ErrorKind::NotFound => Config {
                name: default_name,
                devices: vec![],
            },
            Err(e) => return Err(e.into()),
        };
        Ok(Arc::new(Self {
            dir,
            network,
            config: Mutex::new(config),
            endpoint: OnceCell::new(),
            links: Default::default(),
            dialers: Default::default(),
            pairing: Default::default(),
            listener: Default::default(),
        }))
    }
    fn emit(&self, event: Event) {
        if let Some(listener) = &*lock(&self.listener) {
            listener(event);
        }
    }
    fn update(&self, change: impl FnOnce(&mut Config)) -> Result<()> {
        let mut config = lock(&self.config);
        let mut next = config.clone();
        change(&mut next);
        let path = self.dir.join("devices.json");
        let tmp = self.dir.join("devices.json.tmp");
        let mut file = fs::File::create(&tmp)?;
        file.write_all(&serde_json::to_vec_pretty(&next)?)?;
        file.sync_all()?;
        fs::rename(tmp, path)?;
        *config = next;
        drop(config);
        self.emit(Event::Devices);
        Ok(())
    }
    fn linked(&self, id: EndpointId) -> Event {
        Event::Linked {
            device: id.to_string(),
            first: self.endpoint.get().is_some_and(|own| own.id() < id),
        }
    }
    fn trusts(&self, id: EndpointId) -> bool {
        lock(&self.config).devices.iter().any(|d| d.id == id)
    }

    async fn bind(&self, key: SecretKey, alpn: &[u8]) -> Result<Endpoint> {
        let alpns = vec![alpn.to_vec()];
        // Notice within seconds when a device goes to sleep or loses its network.
        // iroh sends a keep-alive every five seconds.
        let transport = QuicTransportConfig::builder()
            .max_idle_timeout(Some(Duration::from_secs(15).try_into()?))
            .build();
        Ok(match &self.network {
            Network::Internet => {
                let endpoint = Endpoint::builder(presets::N0)
                    .secret_key(key)
                    .transport_config(transport)
                    .alpns(alpns)
                    .bind()
                    .await?;
                // Also find devices on this network directly, so sync works without internet.
                match iroh_mdns_address_lookup::MdnsAddressLookup::builder().build(endpoint.id()) {
                    Ok(mdns) => endpoint.address_lookup()?.add(mdns),
                    Err(e) => eprintln!("Local device discovery is unavailable: {e}"),
                }
                endpoint
            }
            #[cfg(test)]
            Network::Local(known) => {
                let endpoint = Endpoint::builder(presets::Minimal)
                    .relay_mode(iroh::RelayMode::Disabled)
                    .address_lookup(known.clone())
                    .secret_key(key)
                    .transport_config(transport)
                    .alpns(alpns)
                    .bind()
                    .await?;
                known.add_endpoint_info(endpoint.addr());
                endpoint
            }
        })
    }
    fn is_local(&self) -> bool {
        #[cfg(test)]
        return matches!(self.network, Network::Local(_));
        #[cfg(not(test))]
        false
    }
    /// Go online. Until a device is paired, Lanote never uses the network.
    async fn online(self: &Arc<Self>) -> Result<&Endpoint> {
        let endpoint = self
            .endpoint
            .get_or_try_init(|| async {
                let endpoint = self.bind(device_key(&self.dir)?, SYNC).await?;
                let node = self.clone();
                let incoming = endpoint.clone();
                tokio::spawn(async move {
                    while let Some(incoming) = incoming.accept().await {
                        let node = node.clone();
                        tokio::spawn(async move {
                            let Ok(connection) = incoming.await else {
                                return;
                            };
                            if !node.trusts(connection.remote_id()) {
                                connection.close(1u32.into(), b"not paired");
                                return;
                            }
                            let stream = async {
                                let (mut send, recv) = connection.accept_bi().await?;
                                // Tells the caller that we trust it.
                                write_frame(&mut send, &[]).await?;
                                Ok::<_, Error>((send, recv))
                            };
                            if let Ok(Ok((send, recv))) =
                                timeout(Duration::from_secs(10), stream).await
                            {
                                node.run_link(connection, send, recv).await;
                            }
                        });
                    }
                });
                Ok::<_, Error>(endpoint)
            })
            .await?;
        let devices = lock(&self.config).devices.clone();
        for device in devices {
            self.dial(endpoint, device.id);
        }
        Ok(endpoint)
    }
    /// Keep trying to reach a device. Only one side of each pair dials.
    fn dial(self: &Arc<Self>, endpoint: &Endpoint, id: EndpointId) {
        let mut dialers = lock(&self.dialers);
        if endpoint.id() > id || dialers.contains_key(&id) {
            return;
        }
        let (node, endpoint) = (self.clone(), endpoint.clone());
        let task = tokio::spawn(async move {
            let mut wait = 1;
            loop {
                let call = async {
                    let connection = endpoint.connect(EndpointAddr::new(id), SYNC).await?;
                    let (mut send, mut recv) = connection.open_bi().await?;
                    // The other side can't see a stream until something is sent on it.
                    write_frame(&mut send, &[]).await?;
                    // It answers only if it trusts us.
                    read_frame(&mut recv, 0).await?;
                    Ok::<_, Error>((connection, send, recv))
                };
                if let Ok(Ok((connection, send, recv))) =
                    timeout(Duration::from_secs(30), call).await
                {
                    node.run_link(connection, send, recv).await;
                    wait = 1;
                }
                sleep(Duration::from_secs(wait)).await;
                wait = (wait * 2).min(30);
            }
        });
        dialers.insert(id, task.abort_handle());
    }
    /// Pass messages until the connection ends.
    async fn run_link(
        self: &Arc<Self>,
        connection: Connection,
        mut send: SendStream,
        mut recv: RecvStream,
    ) {
        let id = connection.remote_id();
        let (outgoing, mut queue) = mpsc::channel::<Vec<u8>>(64);
        let link = Link {
            connection: connection.clone(),
            outgoing,
        };
        // Hold the lock while telling the window, so events arrive in order.
        {
            let mut links = lock(&self.links);
            if !self.trusts(id) {
                connection.close(1u32.into(), b"not paired");
                return;
            }
            if let Some(old) = links.insert(id, link) {
                old.connection.close(0u32.into(), b"replaced");
                self.emit(Event::Unlinked {
                    device: id.to_string(),
                });
            }
            self.emit(self.linked(id));
        }
        let writer = async {
            while let Some(data) = queue.recv().await {
                if write_frame(&mut send, &data).await.is_err() {
                    break;
                }
            }
        };
        let reader = async {
            while let Ok(data) = read_frame(&mut recv, MAX_MESSAGE).await {
                if !data.is_empty() {
                    self.emit(Event::Message {
                        device: id.to_string(),
                        data: data_encoding::BASE64.encode(&data),
                    });
                }
            }
        };
        tokio::select! { _ = writer => {}, _ = reader => {} }
        connection.close(0u32.into(), b"done");
        let mut links = lock(&self.links);
        // A newer connection may have replaced this one already.
        if links
            .get(&id)
            .is_some_and(|l| l.connection.stable_id() == connection.stable_id())
        {
            links.remove(&id);
            self.emit(Event::Unlinked {
                device: id.to_string(),
            });
        }
    }
    async fn send(&self, id: EndpointId, data: Vec<u8>) -> Result<()> {
        if data.len() > MAX_MESSAGE {
            return Err("This note is too large to sync.".into());
        }
        let outgoing = lock(&self.links).get(&id).map(|l| l.outgoing.clone());
        if let Some(outgoing) = outgoing {
            // Closed meanwhile: the devices compare notes again when they reconnect.
            let _ = outgoing.send(data).await;
        }
        Ok(())
    }
    fn remove(&self, id: EndpointId) -> Result<()> {
        self.update(|c| c.devices.retain(|d| d.id != id))?;
        if let Some(task) = lock(&self.dialers).remove(&id) {
            task.abort();
        }
        let mut links = lock(&self.links);
        if let Some(link) = links.remove(&id) {
            link.connection.close(1u32.into(), b"removed");
            self.emit(Event::Unlinked {
                device: id.to_string(),
            });
        }
        Ok(())
    }

    // --- Pairing -----------------------------------------------------------

    fn cancel_pairing(&self) {
        let mut pairing = lock(&self.pairing);
        pairing.answer = None;
        if let Some(task) = pairing.task.take() {
            task.abort();
        }
    }
    fn start_pairing(
        self: &Arc<Self>,
        attempt: impl Future<Output = Result<String>> + Send + 'static,
    ) {
        self.cancel_pairing();
        let node = self.clone();
        let mut pairing = lock(&self.pairing);
        let task = tokio::spawn(async move {
            let event = match attempt.await {
                Ok(name) => Event::Paired { name },
                Err(e) => Event::PairingFailed {
                    message: e.to_string(),
                },
            };
            node.emit(event);
        });
        pairing.task = Some(task.abort_handle());
    }
    /// Show a code and wait for the other device to enter it.
    async fn pair_show(self: &Arc<Self>) -> Result<String> {
        self.online().await?;
        let code = Code::generate();
        let shown = code.display();
        let door = self.bind(code.endpoint_key(), PAIR).await?;
        if !self.is_local() {
            // Without internet this never finishes, but the local network may still work.
            let _ = timeout(Duration::from_secs(8), door.online()).await;
        }
        let node = self.clone();
        self.start_pairing(async move {
            let result = timeout(CODE_LIFETIME, node.admit(&door, code)).await;
            door.close().await;
            result.map_err(|_| "The code expired. Show a new one to try again.")?
        });
        Ok(shown)
    }
    async fn admit(self: &Arc<Self>, door: &Endpoint, code: Code) -> Result<String> {
        for _ in 0..MAX_GUESSES {
            let incoming = door.accept().await.ok_or("Pairing stopped.")?;
            let greeting = async {
                let connection = incoming.await?;
                let (send, mut recv) = connection.accept_bi().await?;
                let proof = read_frame(&mut recv, 32).await?;
                Ok::<_, Error>((connection, send, recv, proof))
            };
            let Ok(Ok((connection, mut send, mut recv, proof))) =
                timeout(Duration::from_secs(10), greeting).await
            else {
                continue;
            };
            // Hashing both hides how much of a wrong guess matched.
            if Sha256::digest(&proof) != Sha256::digest(code.proof()) {
                connection.close(1u32.into(), b"wrong code");
                continue;
            }
            // The code is now used up: this function never accepts another device.
            let own = self.online().await?.id();
            let hello = Device {
                id: own,
                name: lock(&self.config).name.clone(),
            };
            write_frame(&mut send, &serde_json::to_vec(&hello)?).await?;
            let name: String = serde_json::from_slice(&read_frame(&mut recv, 1024).await?)?;
            let other = Device {
                id: connection.remote_id(),
                name: clean_name(&name)?,
            };
            return self.agree(own, other, connection, send, recv).await;
        }
        Err("Too many wrong codes. Show a new one to try again.".into())
    }
    /// Enter the code shown by the other device.
    async fn pair_enter(self: &Arc<Self>, text: &str) -> Result<()> {
        let code = Code::parse(text)?;
        let endpoint = self.online().await?.clone();
        let node = self.clone();
        self.start_pairing(async move {
            let connection = timeout(
                FIND_TIME,
                endpoint.connect(EndpointAddr::new(code.endpoint_key().public()), PAIR),
            )
            .await
            .ok()
            .and_then(|r| r.ok())
            .ok_or("No device is showing that code. Check it, and that both are online.")?;
            let (mut send, mut recv) = connection.open_bi().await?;
            write_frame(&mut send, &code.proof()).await?;
            let mut other: Device = serde_json::from_slice(&read_frame(&mut recv, 1024).await?)?;
            other.name = clean_name(&other.name)?;
            let name = lock(&node.config).name.clone();
            write_frame(&mut send, &serde_json::to_vec(&name)?).await?;
            node.agree(endpoint.id(), other, connection, send, recv)
                .await
        });
        Ok(())
    }
    /// Both people confirm, then both devices remember each other.
    async fn agree(
        self: &Arc<Self>,
        own: EndpointId,
        other: Device,
        connection: Connection,
        mut send: SendStream,
        mut recv: RecvStream,
    ) -> Result<String> {
        if own == other.id {
            return Err("That code is from this device.".into());
        }
        let (answer, answered) = oneshot::channel();
        lock(&self.pairing).answer = Some(answer);
        self.emit(Event::Confirm {
            name: other.name.clone(),
            check: check_digits(own, other.id),
        });
        let decide = async {
            let ours = answered.await.unwrap_or(false);
            write_frame(&mut send, &[ours.into()]).await?;
            if !ours {
                let _ = send.finish();
                let _ = timeout(Duration::from_secs(2), connection.closed()).await;
                return Err::<(), Error>("Pairing cancelled.".into());
            }
            Ok(())
        };
        let hear = async {
            let theirs = read_frame(&mut recv, 1).await;
            if theirs.is_ok_and(|answer| answer == [1]) {
                Ok(())
            } else {
                Err("The other device cancelled pairing.".into())
            }
        };
        timeout(CONFIRM_TIME, async { tokio::try_join!(decide, hear) })
            .await
            .map_err(|_| "Nobody confirmed in time. Try again.")??;
        self.update(|c| {
            c.devices.retain(|d| d.id != other.id);
            c.devices.push(other.clone());
        })?;
        // Let the other side read our answer before the connection goes away.
        let _ = send.finish();
        let _ = timeout(Duration::from_secs(1), connection.closed()).await;
        self.online().await?; // starts dialing the new device
        Ok(other.name)
    }
}

// --- Commands ----------------------------------------------------------------

#[derive(Serialize)]
pub struct Overview {
    id: Option<String>,
    name: String,
    devices: Vec<Device>,
}
type Reply<T> = std::result::Result<T, String>;
pub struct Devices(pub Arc<Node>);

pub fn open(app: &tauri::AppHandle) -> Result<Devices> {
    use tauri::Manager;
    let name = std::env::var("COMPUTERNAME")
        .ok()
        .or_else(|| fs::read_to_string("/etc/hostname").ok())
        .and_then(|n| clean_name(&n).ok())
        .unwrap_or_else(|| "My device".into());
    let dir = app.path().app_data_dir()?;
    Ok(Devices(Node::load(dir, Network::Internet, name)?))
}
fn parse(id: &str) -> Reply<EndpointId> {
    id.parse().map_err(|_| "Unknown device.".into())
}

/// Tell connected devices that we are leaving, instead of letting them time out.
pub async fn leave(devices: &Devices) {
    if let Some(endpoint) = devices.0.endpoint.get() {
        let _ = timeout(Duration::from_secs(2), endpoint.close()).await;
    }
}
/// Start reporting events to the window, beginning with the current links.
#[tauri::command]
pub async fn sync_start(
    sync: tauri::State<'_, Devices>,
    events: tauri::ipc::Channel<Event>,
) -> Reply<()> {
    let node = &sync.0;
    {
        let links = lock(&node.links);
        *lock(&node.listener) = Some(Box::new(move |event| {
            let _ = events.send(event);
        }));
        for id in links.keys() {
            node.emit(node.linked(*id));
        }
    }
    if lock(&node.config).devices.is_empty() {
        return Ok(());
    }
    node.online().await.map(|_| ()).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn sync_devices(sync: tauri::State<'_, Devices>) -> Reply<Overview> {
    let config = lock(&sync.0.config).clone();
    Ok(Overview {
        id: sync.0.endpoint.get().map(|e| e.id().to_string()),
        name: config.name,
        devices: config.devices,
    })
}
#[tauri::command]
pub async fn sync_send(sync: tauri::State<'_, Devices>, device: String, data: String) -> Reply<()> {
    let data = data_encoding::BASE64
        .decode(data.as_bytes())
        .map_err(|e| e.to_string())?;
    let sent = sync.0.send(parse(&device)?, data).await;
    sent.map_err(|e| e.to_string())
}
/// Rename a paired device here, or this device if no ID is given.
#[tauri::command]
pub async fn device_rename(
    sync: tauri::State<'_, Devices>,
    device: Option<String>,
    name: String,
) -> Reply<()> {
    let name = clean_name(&name).map_err(|e| e.to_string())?;
    let id = device.as_deref().map(parse).transpose()?;
    let changed = sync.0.update(|c| match id {
        None => c.name = name,
        Some(id) => {
            if let Some(d) = c.devices.iter_mut().find(|d| d.id == id) {
                d.name = name;
            }
        }
    });
    changed.map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn device_remove(sync: tauri::State<'_, Devices>, device: String) -> Reply<()> {
    sync.0.remove(parse(&device)?).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn pair_show(sync: tauri::State<'_, Devices>) -> Reply<String> {
    sync.0.pair_show().await.map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn pair_enter(sync: tauri::State<'_, Devices>, code: String) -> Reply<()> {
    sync.0.pair_enter(&code).await.map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn pair_confirm(sync: tauri::State<'_, Devices>, accept: bool) -> Reply<()> {
    let answer = lock(&sync.0.pairing).answer.take();
    if let Some(answer) = answer {
        let _ = answer.send(accept);
    }
    Ok(())
}
#[tauri::command]
pub async fn pair_cancel(sync: tauri::State<'_, Devices>) -> Reply<()> {
    sync.0.cancel_pairing();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use iroh::address_lookup::memory::MemoryLookup;

    struct Test {
        node: Arc<Node>,
        events: mpsc::UnboundedReceiver<Event>,
        dir: PathBuf,
    }
    impl Drop for Test {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }
    fn device(name: &str, network: &MemoryLookup) -> Test {
        let network = Network::Local(network.clone());
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let node = Node::load(dir.clone(), network, name.into()).unwrap();
        let (tx, events) = mpsc::unbounded_channel();
        *lock(&node.listener) = Some(Box::new(move |e| {
            let _ = tx.send(e);
        }));
        Test { node, events, dir }
    }
    impl Test {
        /// The next event `pick` accepts, skipping others.
        async fn until<T>(&mut self, pick: impl Fn(&Event) -> Option<T>) -> T {
            timeout(Duration::from_secs(20), async {
                loop {
                    let event = self.events.recv().await.unwrap();
                    if let Some(found) = pick(&event) {
                        return found;
                    }
                }
            })
            .await
            .expect("event did not arrive")
        }
        async fn confirm(&mut self, accept: bool) -> String {
            let check = self
                .until(|e| match e {
                    Event::Confirm { check, .. } => Some(check.clone()),
                    _ => None,
                })
                .await;
            let answer = lock(&self.node.pairing).answer.take().unwrap();
            answer.send(accept).unwrap();
            check
        }
        async fn failure(&mut self) -> String {
            self.until(|e| match e {
                Event::PairingFailed { message } => Some(message.clone()),
                _ => None,
            })
            .await
        }
        async fn linked(&mut self) {
            self.until(|e| matches!(e, Event::Linked { .. }).then_some(()))
                .await
        }
        fn id(&self) -> EndpointId {
            self.node.endpoint.get().unwrap().id()
        }
    }

    #[tokio::test]
    async fn pair_talk_and_remove() {
        let network = MemoryLookup::new();
        let (mut a, mut b) = (device("Laptop", &network), device("Desk", &network));
        let code = a.node.pair_show().await.unwrap();
        b.node.pair_enter(&code.to_lowercase()).await.unwrap();
        let (x, y) = tokio::join!(a.confirm(true), b.confirm(true));
        assert_eq!(x, y);
        a.linked().await;
        b.linked().await;
        assert_eq!(lock(&a.node.config).devices[0].name, "Desk");
        assert_eq!(lock(&b.node.config).devices[0].name, "Laptop");

        let big = vec![7; 3_000_000];
        a.node.send(b.id(), big.clone()).await.unwrap();
        a.node.send(b.id(), b"second".to_vec()).await.unwrap();
        for expected in [big, b"second".to_vec()] {
            let data = b
                .until(|e| match e {
                    Event::Message { data, .. } => Some(data.clone()),
                    _ => None,
                })
                .await;
            assert_eq!(
                data_encoding::BASE64.decode(data.as_bytes()).unwrap(),
                expected
            );
        }

        // The used code no longer works.
        let mut c = device("Third", &network);
        c.node.pair_enter(&code).await.unwrap();
        c.failure().await;

        let (a_id, b_id) = (a.id(), b.id());
        a.node.remove(b_id).unwrap();
        b.until(|e| matches!(e, Event::Unlinked { .. }).then_some(()))
            .await;
        // b still trusts a and may keep calling, but a refuses.
        let refused = b
            .node
            .endpoint
            .get()
            .unwrap()
            .connect(EndpointAddr::new(a_id), SYNC);
        refused.await.unwrap().closed().await;
        assert!(lock(&a.node.links).is_empty());
        assert!(Config::default().devices.is_empty());
    }

    #[tokio::test]
    async fn pairing_needs_the_right_code_and_both_answers() {
        let network = MemoryLookup::new();
        let (mut a, mut b) = (device("A", &network), device("B", &network));
        assert!(b.node.pair_enter("ABCD").await.is_err());

        // Someone who found the temporary endpoint but doesn't know the code
        let code = Code::parse(&a.node.pair_show().await.unwrap()).unwrap();
        let stranger = b.node.online().await.unwrap().clone();
        for _ in 0..MAX_GUESSES {
            let door = EndpointAddr::new(code.endpoint_key().public());
            let connection = stranger.connect(door, PAIR).await.unwrap();
            let (mut send, _recv) = connection.open_bi().await.unwrap();
            write_frame(&mut send, &[0; 32]).await.unwrap();
            connection.closed().await;
        }
        assert!(a.failure().await.contains("Too many"));

        let code = a.node.pair_show().await.unwrap();
        b.node.pair_enter(&code).await.unwrap();
        tokio::join!(a.confirm(true), b.confirm(false));
        let (x, y) = tokio::join!(a.failure(), b.failure());
        assert!(
            x.contains("other device") && y.contains("cancelled"),
            "{x} {y}"
        );
        assert!(lock(&a.node.config).devices.is_empty());
        assert!(lock(&b.node.config).devices.is_empty());
    }

    #[test]
    fn codes_survive_misreading_and_keys_persist() {
        let code = Code::generate();
        let sloppy = code.display().replace('O', "0").replace('I', "1");
        assert_eq!(Code::parse(&sloppy).unwrap().0, code.0);
        assert_ne!(code.proof(), code.endpoint_key().to_bytes());
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let key = device_key(&dir).unwrap();
        assert_eq!(device_key(&dir).unwrap().to_bytes(), key.to_bytes());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(dir.join("device.key"))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        fs::remove_dir_all(dir).unwrap();
    }
}
