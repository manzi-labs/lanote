import { Button } from "@/components/ui/button";
import { useNotes, actions, preview } from "@/notes/useNotes";
import { defaults, basename } from "@/notes/files";
import { pickVault } from "@/notes/FileBrowser";
import { SettingRow, SettingSection, SettingSwitch, SettingSelect } from "./controls";

export function VaultsPage() {
  const { vault, registry: r, error } = useNotes();
  if (preview) return <p>Open the Lanote app to manage local vaults.</p>;
  return (
    <>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <SettingSection title="Storage">
        {vault && (
          <div className="mb-4">
            <strong>{basename(vault.path)}</strong>
            <p className="mb-2 break-all text-xs text-muted-foreground">{vault.path}</p>
            {!r.mobile && (
              <Button size="sm" variant="outline" onClick={() => actions.reveal()}>
                Reveal in file manager
              </Button>
            )}
          </div>
        )}
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => actions.patch({ dialog: "manage" })}>
            Manage vaults
          </Button>
          <Button variant="outline" size="sm" onClick={() => actions.patch({ dialog: "create" })}>
            Create vault
          </Button>
          {!r.mobile && (
            <Button variant="outline" size="sm" onClick={() => pickVault()}>
              Open folder as vault
            </Button>
          )}
        </div>
        <p className="text-sm">Default vault directory</p>
        <p className="mb-2 break-all text-xs text-muted-foreground">{r.directory}</p>
        {!r.mobile && (
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                const directory = await actions.pick();
                if (directory) actions.preferences({ directory });
              } catch (e) {
                actions.patch({ error: String(e) });
              }
            }}
          >
            Change directory for future vaults
          </Button>
        )}
      </SettingSection>
      <SettingSection title="Startup">
        <SettingRow label="Open last vault on startup">
          {(id) => (
            <SettingSwitch
              labelledBy={id}
              checked={r.reopen}
              onCheckedChange={(reopen) => actions.preferences({ reopen })}
            />
          )}
        </SettingRow>
        <SettingRow label="Restore open tabs">
          {(id) => (
            <SettingSwitch
              labelledBy={id}
              checked={r.restore}
              onCheckedChange={(restore) => actions.preferences({ restore })}
            />
          )}
        </SettingRow>
      </SettingSection>
    </>
  );
}
export function FilesPage() {
  const { settings: s, entries, vault, error } = useNotes();
  if (!vault) return <p className="text-sm">Open a vault to configure its files.</p>;
  const configure = actions.configure;
  const toggle = (
    key: "auto" | "extensions" | "hidden" | "foldersFirst" | "reveal" | "remember" | "descending",
    label: string,
  ) => (
    <SettingRow label={label}>
      {(id) => (
        <SettingSwitch
          labelledBy={id}
          checked={s[key]}
          onCheckedChange={(value) => configure({ [key]: value })}
        />
      )}
    </SettingRow>
  );
  return (
    <div className="[&_select]:max-w-[44vw] md:[&_select]:max-w-56">
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <SettingSection title={basename(vault.path)}>
        <SettingRow label="Default location for new notes">
          {(id) => (
            <SettingSelect
              labelledBy={id}
              value={s.location}
              onValueChange={(location) => configure({ location })}
              options={[
                { value: "root", label: "Vault folder" },
                { value: "current", label: "Same folder as current file" },
                { value: "specific", label: "In the folder specified below" },
              ]}
            />
          )}
        </SettingRow>
        {s.location === "specific" && (
          <SettingRow label="Notes folder">
            {(id) => (
              <SettingSelect
                labelledBy={id}
                value={s.folder}
                onValueChange={(folder) => configure({ folder })}
                options={[
                  { value: "", label: "Vault root" },
                  ...entries.filter((e) => e.folder).map((e) => ({ label: e.path, value: e.path })),
                ]}
              />
            )}
          </SettingRow>
        )}
        <SettingRow label="Default new note name">
          {(id) => (
            <input
              key={s.name}
              aria-labelledby={id}
              className="w-32 border px-2 py-1 text-sm"
              defaultValue={s.name}
              onBlur={(e) => {
                const name = e.target.value.trim() || defaults.name;
                e.target.value = name;
                if (name !== s.name) configure({ name });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
          )}
        </SettingRow>
        {toggle("auto", "Automatically save changes")}
        <SettingRow label="Autosave delay">
          {(id) => (
            <SettingSelect
              labelledBy={id}
              value={String(s.delay)}
              onValueChange={(v) => configure({ delay: Number(v) })}
              options={[250, 500, 1000, 2000, 5000].map((ms) => ({
                label: ms / 1000 + " s",
                value: String(ms),
              }))}
            />
          )}
        </SettingRow>
      </SettingSection>
      <SettingSection title="File browser">
        {toggle("extensions", "Show Markdown extensions")}
        {toggle("hidden", "Show hidden files")}
        <SettingRow label="Sort files by">
          {(id) => (
            <SettingSelect
              labelledBy={id}
              value={s.sort}
              onValueChange={(sort) => configure({ sort })}
              options={[
                { value: "name", label: "Name" },
                { value: "created", label: "Date created" },
                { value: "modified", label: "Date modified" },
              ]}
            />
          )}
        </SettingRow>
        {toggle("descending", "Descending order")}
        {toggle("foldersFirst", "Folders first")}
        {toggle("reveal", "Reveal active file in explorer")}
        {toggle("remember", "Remember expanded folders")}
      </SettingSection>
      <Button size="sm" variant="outline" onClick={() => configure(defaults)}>
        Reset file settings
      </Button>
    </div>
  );
}
