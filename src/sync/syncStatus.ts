import { useSyncExternalStore } from "react";

/** Is the user logged in, and can we reach the sync server? */
export type AuthStatus =
  | { state: "signed-out" }
  | { state: "connecting" }
  | { state: "signed-in"; user: string }
  | { state: "offline"; user: string } // logged in, but the server can't be reached
  | { state: "error"; message: string };

/** A running upload or download. total = 0 means "size not known yet". */
export type Transfer = {
  direction: "upload" | "download";
  done: number;
  total: number;
};

export type SyncStatus = { auth: AuthStatus; transfer: Transfer | null };

// A tiny store outside React. The sync backend (Tauri events, later) calls
// setSyncStatus; components read it with useSyncStatus.
let status: SyncStatus = { auth: { state: "signed-out" }, transfer: null };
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
