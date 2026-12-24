import { useSyncExternalStore } from "react";

/** Where a paired device stands. "unshared" means online, but with no vault in common. */
export type SyncState = "offline" | "syncing" | "synced" | "unshared";
export type DeviceStatus = { name: string; state: SyncState };

/** A running upload or download. total = 0 means "size not known yet". */
export type Transfer = {
  direction: "upload" | "download";
  done: number;
  total: number;
};

export type SyncStatus = {
  devices: DeviceStatus[];
  error: string | null;
  transfer: Transfer | null;
};

/** `theirs` is undefined until the device has sent its vault list. */
export function syncState(
  online: boolean,
  own: string[],
  theirs: string[] | undefined,
  isSynced: (vault: string) => boolean,
): SyncState {
  if (!online) return "offline";
  if (!theirs) return "syncing";
  const shared = own.filter((id) => theirs.includes(id));
  if (!shared.length) return "unshared";
  return shared.every(isSynced) ? "synced" : "syncing";
}

export function countDevices(devices: DeviceStatus[]) {
  return {
    total: devices.length,
    online: devices.filter((d) => d.state !== "offline").length,
    synced: devices.filter((d) => d.state === "synced").length,
  };
}

export function deviceSummary(devices: DeviceStatus[]) {
  const { total, online, synced } = countDevices(devices);
  if (!total) return "No devices";
  const parts = [];
  if (!synced || synced < online) parts.push(`${online} online`);
  if (synced) parts.push(`${synced} synced`);
  return `${total} ${total === 1 ? "device" : "devices"} · ${parts.join(", ")}`;
}

// A tiny store outside React. devices.ts and the notes store call
// setSyncStatus; components read it with useSyncStatus.
let status: SyncStatus = { devices: [], error: null, transfer: null };
const listeners = new Set<() => void>();

export function setSyncStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((notify) => notify());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useSyncStatus() {
  return useSyncExternalStore(subscribe, () => status);
}
