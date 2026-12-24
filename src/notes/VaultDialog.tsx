import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Button } from "@/components/ui/button";
import { actions, useNotes, type Vault } from "./useNotes";
import { basename } from "./files";
import { pickVault } from "./FileBrowser";
import { RemoteVaults } from "@/settings/DevicesPage";

export function Welcome() {
  const { registry, ready } = useNotes();
  if (!ready) return <p className="m-auto">Opening Lanote…</p>;
  return (
    <div className="m-auto flex flex-col gap-3 p-6">
      <h1 className="text-xl font-medium">Welcome to Lanote</h1>
      <p className="mb-2 text-sm text-muted-foreground">Choose a home for your Markdown notes.</p>
      <Button onClick={() => actions.patch({ dialog: "create" })}>Create new vault</Button>
      {!registry.mobile && (
        <Button variant="outline" onClick={() => pickVault()}>
          Open folder as vault
        </Button>
      )}
      {!!registry.vaults.length && (
        <Button variant="ghost" onClick={() => actions.patch({ dialog: "manage" })}>
          Manage vaults
        </Button>
      )}
    </div>
  );
}

export function VaultDialog() {
  const { dialog, registry: r, entries, error, vault } = useNotes();
  const [name, setName] = useState("");
  const [directory, setDirectory] = useState(r.directory);
  const [edit, setEdit] = useState<{ vault: Vault; name: string }>();
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const revert = () => {
    setEdit(undefined);
    setReview(false);
    actions.patch({ error: undefined });
  };
  const close = () => {
    if (saving) return;
    if (review) return revert();
    if (edit) return setReview(true);
    actions.patch({ dialog: undefined, error: undefined });
  };
  const confirm = async () => {
    if (!edit || saving) return;
    setSaving(true);
    try {
      await actions.renameVault(edit.vault.id, edit.name);
      revert();
    } catch {
      // The queue reports the native error. Keep the draft for correction.
      setReview(false);
    } finally {
      setSaving(false);
    }
  };
  const field = "w-full border bg-background px-3 py-2";
  const files = entries.filter((e) => !e.folder && e.path.toLowerCase().includes(name.toLowerCase()));
  return (
    <Dialog.Root
      open={!!dialog}
      disablePointerDismissal={!!edit}
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          onPointerDown={() => {
            if (edit && !review) setReview(true);
          }}
          className="fixed inset-0 z-[70] bg-black/40"
        />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-[71] max-h-[88dvh] w-[min(92vw,30rem)] -translate-x-1/2 -translate-y-1/2 overflow-auto border bg-background p-5 text-sm shadow-xl">
          <Dialog.Title className="mb-4 text-lg font-medium">
            {review
              ? "Rename vault?"
              : dialog === "create"
                ? "Create new vault"
                : dialog === "open"
                  ? "Open note"
                  : "Manage vaults"}
          </Dialog.Title>
          {error && (
            <p role="alert" className="mb-3 break-words text-destructive">
              {error}
            </p>
          )}
          {review && edit ? (
            <>
              <Dialog.Description aria-live="polite" className="break-words">
                Rename the folder <strong>{basename(edit.vault.path)}</strong> to{" "}
                <strong>“{edit.name}”</strong> on disk?
              </Dialog.Description>
              {!edit.name.trim() && <p role="alert">A vault name cannot be empty.</p>}
              <p className="mt-2 break-all text-xs text-muted-foreground">{edit.vault.path}</p>
              <div className="mt-5 flex justify-end gap-2">
                <Button autoFocus variant="outline" disabled={saving} onClick={revert}>
                  Revert
                </Button>
                <Button disabled={saving || !edit.name.trim()} onClick={confirm}>
                  {saving ? "Renaming…" : "Confirm rename"}
                </Button>
              </div>
            </>
          ) : dialog === "open" ? (
            <>
              <input
                autoFocus
                placeholder="Find a Markdown file…"
                aria-label="Find note"
                className={field}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && files.length) actions.open(files[0].path);
                }}
              />
              {files.map((e) => (
                <button
                  key={e.path}
                  className="block w-full break-all p-2 text-left hover:bg-muted"
                  onClick={() => actions.open(e.path)}
                >
                  {e.path}
                </button>
              ))}
              {!files.length && <p className="py-3">No matching notes</p>}
            </>
          ) : dialog === "create" ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                actions.manage("create", { directory, name });
              }}
            >
              <label>
                Vault name
                <input
                  required
                  autoFocus
                  className={field}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <div className="flex items-center justify-between">
                Location
                {!r.mobile && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      try {
                        setDirectory((await actions.pick()) ?? directory);
                      } catch (e) {
                        actions.patch({ error: String(e) });
                      }
                    }}
                  >
                    Browse
                  </Button>
                )}
              </div>
              <p className="break-all text-muted-foreground">
                {directory}
                {directory.includes("\\") ? "\\" : "/"}
                {name}
              </p>
              <Button type="submit">Create vault</Button>
            </form>
          ) : (
            <>
              {r.vaults.map((v) => {
                const original = basename(v.path);
                const editing = edit?.vault.id === v.id;
                return (
                  <div key={v.id} className="mb-3 border-b pb-3">
                    <div className="flex items-center gap-2">
                      <input
                        className="min-w-0 flex-1 border bg-background px-2 py-1.5 font-medium focus-visible:outline-primary"
                        aria-label={`Vault name for ${v.path}`}
                        autoFocus={editing}
                        value={editing ? edit.name : original}
                        onChange={(event) => {
                          const value = event.target.value;
                          setEdit(value === original ? undefined : { vault: v, name: value });
                        }}
                        onBlur={() => {
                          if (editing) setReview(true);
                        }}
                        onKeyDown={(event) => {
                          if (event.nativeEvent.isComposing) return;
                          if (event.key === "Enter") event.currentTarget.blur();
                          if (event.key === "Escape" && editing) {
                            event.preventDefault();
                            event.stopPropagation();
                            revert();
                          }
                        }}
                      />
                      {!r.mobile && (
                        <Button size="sm" variant="outline" onClick={() => actions.reveal("", v.id)}>
                          Reveal
                        </Button>
                      )}
                      {v.id === vault?.id ? (
                        <span className="text-xs text-muted-foreground">Current</span>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => actions.manage("select", { id: v.id })}
                        >
                          Open
                        </Button>
                      )}
                    </div>
                    <p className="mt-1.5 break-all text-xs text-muted-foreground">{v.path}</p>
                  </div>
                );
              })}
              <RemoteVaults />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => actions.patch({ dialog: "create" })}>Create vault</Button>
                {!r.mobile && (
                  <Button variant="outline" onClick={() => pickVault()}>
                    Open folder as vault
                  </Button>
                )}
              </div>
            </>
          )}
          {!review && (
            <div className="mt-3 flex justify-end">
              <Button variant="ghost" onClick={close}>
                Close
              </Button>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
