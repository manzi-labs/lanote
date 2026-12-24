import { useState } from "react";
import { Button } from "@/components/ui/button";
import { actions, preview, useNotes } from "@/notes/useNotes";
import { type Device, type Pairing, deviceActions, useDevices } from "@/sync/devices";
import { SettingSection } from "./controls";

const field =
  "h-8 min-w-0 flex-1 border bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50";

function NameField({ device, name, label }: { device: string | null; name: string; label: string }) {
  return (
    <input
      key={name}
      aria-label={label}
      className={field}
      defaultValue={name}
      maxLength={60}
      onBlur={(e) => {
        const next = e.target.value.trim();
        if (!next) e.target.value = name;
        else if (next !== name) report(deviceActions.rename(device, next));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
function report(task: Promise<unknown>) {
  void task.catch((error) => actions.patch({ error: String(error) }));
}

function DeviceRow({ device, online }: { device: Device; online: boolean }) {
  const [removing, setRemoving] = useState(false);
  return (
    <div className="border-b py-3">
      <div className="flex items-center gap-2">
        <NameField device={device.id} name={device.name} label={`Name of ${device.name}`} />
        <span className="w-16 text-xs text-muted-foreground">{online ? "Connected" : "Offline"}</span>
        <Button size="sm" variant="outline" onClick={() => setRemoving(!removing)}>
          {removing ? "Keep" : "Remove"}
        </Button>
      </div>
      {removing && (
        <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
          <p className="flex-1">
            {device.name} will stop syncing with this device. Notes already on it stay there. Remove it on
            your other devices too, or changes can still reach it through them.
          </p>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => report(deviceActions.remove(device.id))}
          >
            Remove device
          </Button>
        </div>
      )}
    </div>
  );
}

function PairingSteps({ pairing }: { pairing: Pairing }) {
  const stop = (label: string) => (
    <Button size="sm" variant="outline" onClick={deviceActions.stopPairing}>
      {label}
    </Button>
  );
  switch (pairing.step) {
    case "starting":
      return (
        <>
          <p>Going online…</p>
          {stop("Cancel")}
        </>
      );
    case "searching":
      return (
        <>
          <p>Looking for the other device…</p>
          {stop("Cancel")}
        </>
      );
    case "showing":
      return (
        <>
          <p>On your other device, open Settings, then Devices, and enter this code:</p>
          <p className="font-mono text-xl tracking-wider select-all">{pairing.code}</p>
          <p className="text-xs text-muted-foreground">
            It works once, for five minutes. Anyone who has it can ask to pair, so don’t share it.
          </p>
          {stop("Cancel")}
        </>
      );
    case "confirm":
      return (
        <>
          <p>
            Pair with <strong>{pairing.name}</strong>? Both devices should show the same number:
          </p>
          <p className="font-mono text-xl">{pairing.check}</p>
          <p className="text-xs text-muted-foreground">
            Paired devices can read and change every vault you have on both, and copy the others.
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => deviceActions.confirm(true)}>
              Pair
            </Button>
            <Button size="sm" variant="outline" onClick={() => deviceActions.confirm(false)}>
              Cancel
            </Button>
          </div>
        </>
      );
    case "waiting":
      return (
        <>
          <p>Now confirm on {pairing.name}.</p>
          {stop("Cancel")}
        </>
      );
    case "done":
      return (
        <>
          <p>Paired with {pairing.name}. Vaults that both devices have will sync.</p>
          {stop("Done")}
        </>
      );
    case "failed":
      return (
        <>
          <p role="alert" className="text-destructive">
            {pairing.message}
          </p>
          {stop("Close")}
        </>
      );
  }
}

export function DevicesPage() {
  const { name, devices, linked, pairing } = useDevices();
  const { error } = useNotes();
  const [code, setCode] = useState("");
  if (preview) return <p className="text-sm">Open the Lanote app to pair devices.</p>;
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <SettingSection title="This device">
        <div className="flex py-3">
          <NameField device={null} name={name} label="Name of this device" />
        </div>
      </SettingSection>
      <SettingSection title="Paired devices">
        {devices.map((d) => (
          <DeviceRow key={d.id} device={d} online={linked.includes(d.id)} />
        ))}
        {!devices.length && (
          <p className="py-3 text-sm text-muted-foreground">
            No devices yet. Paired devices sync notes directly with each other, whenever both are online.
          </p>
        )}
        <RemoteVaults />
      </SettingSection>
      <SettingSection title="Pair a device">
        <div aria-live="polite" className="flex flex-col items-start gap-3 py-3 text-sm">
          {pairing ? (
            <PairingSteps pairing={pairing} />
          ) : (
            <>
              <Button size="sm" onClick={deviceActions.showCode}>
                Show a pairing code
              </Button>
              <form
                className="flex w-full gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void deviceActions.enterCode(code);
                  setCode("");
                }}
              >
                <input
                  aria-label="Code from the other device"
                  placeholder="Or enter the other device’s code"
                  className={field}
                  value={code}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setCode(e.target.value)}
                />
                <Button type="submit" size="sm" variant="outline" disabled={!code.trim()}>
                  Connect
                </Button>
              </form>
            </>
          )}
        </div>
      </SettingSection>
    </>
  );
}

/** Vaults on connected devices that this one doesn't have yet. */
export function RemoteVaults() {
  const { devices, linked, vaults } = useDevices();
  const { registry } = useNotes();
  const [busy, setBusy] = useState(false);
  const own = new Set(registry.vaults.map((v) => v.id));
  const found = new Map<string, { name: string; from: string }>();
  for (const device of devices)
    if (linked.includes(device.id))
      for (const v of vaults[device.id] ?? [])
        if (!own.has(v.id) && !found.has(v.id)) found.set(v.id, { name: v.name, from: device.name });
  if (!found.size) return null;
  return (
    <div className="py-3 text-sm">
      <p className="mb-2">Add a vault from another device</p>
      {[...found].map(([id, { name, from }]) => (
        <div key={id} className="flex items-center gap-2 py-1">
          <span className="min-w-0 flex-1 truncate">
            {name} <span className="text-muted-foreground">on {from}</span>
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              report(actions.join(id, name).finally(() => setBusy(false)));
            }}
          >
            Add
          </Button>
        </div>
      ))}
      <p className="mt-1 break-all text-xs text-muted-foreground">Saved in {registry.directory}</p>
    </div>
  );
}
