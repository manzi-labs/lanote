import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { appDataDir } from "@tauri-apps/api/path";
import { Button } from "@/components/ui/button";
import type { EditMode } from "@/editor/viewMode";
import { useSyncStatus } from "@/sync/syncStatus";
import { Segmented, SettingRow, SettingSection, SettingSelect, SettingSwitch, SettingText } from "./controls";
import { FONT_PRESETS, type FontPreset } from "./fonts";
import { PalettePicker } from "./PalettePicker";
import { type Theme, setSetting, useSettings } from "./settings";

export function GeneralPage() {
  const s = useSettings();
  return (
    <>
      <SettingRow label="Default editing mode" description="The mode new tabs open in.">
        {(id) => (
          <Segmented<EditMode>
            labelledBy={id}
            value={s.defaultEditMode}
            onValueChange={(v) => setSetting("defaultEditMode", v)}
            options={[
              { value: "live", label: "Live preview" },
              { value: "source", label: "Source" },
            ]}
          />
        )}
      </SettingRow>
      <SettingRow label="Open notes in reading view" description="New tabs start rendered instead of editable.">
        {(id) => (
          <SettingSwitch labelledBy={id} checked={s.openInReading} onCheckedChange={(v) => setSetting("openInReading", v)} />
        )}
      </SettingRow>
    </>
  );
}

export function EditorSettingsPage() {
  const s = useSettings();
  return (
    <>
      <SettingSection title="Display">
        <SettingRow label="Show line numbers" description="The gutter on the left, with the line numbers and fold arrows.">
          {(id) => <SettingSwitch labelledBy={id} checked={s.lineNumbers} onCheckedChange={(v) => setSetting("lineNumbers", v)} />}
        </SettingRow>
        <SettingRow
          label="Relative line numbers"
          description="Show how far each line is from the cursor, like Vim's relativenumber. Needs line numbers on."
        >
          {(id) => (
            <SettingSwitch
              labelledBy={id}
              disabled={!s.lineNumbers}
              checked={s.relativeLineNumbers}
              onCheckedChange={(v) => setSetting("relativeLineNumbers", v)}
            />
          )}
        </SettingRow>
        <SettingRow label="Highlight the current line">
          {(id) => (
            <SettingSwitch
              labelledBy={id}
              checked={s.highlightActiveLine}
              onCheckedChange={(v) => setSetting("highlightActiveLine", v)}
            />
          )}
        </SettingRow>
        <SettingRow label="Wrap long lines" description="Off: long lines scroll sideways instead.">
          {(id) => <SettingSwitch labelledBy={id} checked={s.wrapLines} onCheckedChange={(v) => setSetting("wrapLines", v)} />}
        </SettingRow>
        <SettingRow label="Readable line length" description="Keep lines at most 800px wide, however wide the window.">
          {(id) => (
            <SettingSwitch labelledBy={id} checked={s.readableWidth} onCheckedChange={(v) => setSetting("readableWidth", v)} />
          )}
        </SettingRow>
      </SettingSection>

      <SettingSection title="Typing">
        <SettingRow label="Auto-pair brackets and quotes" description="Typing ( [ { or a quote also inserts the closing one.">
          {(id) => <SettingSwitch labelledBy={id} checked={s.autoPair} onCheckedChange={(v) => setSetting("autoPair", v)} />}
        </SettingRow>
        <SettingRow label="Spellcheck" description="Underline misspelled words, using your system's dictionary.">
          {(id) => <SettingSwitch labelledBy={id} checked={s.spellcheck} onCheckedChange={(v) => setSetting("spellcheck", v)} />}
        </SettingRow>
      </SettingSection>

      <SettingSection title="Vim">
        <SettingRow
          label="Vim key bindings"
          description="Edit with Vim motions and modes. The current mode shows in the status bar."
        >
          {(id) => <SettingSwitch labelledBy={id} checked={s.vim} onCheckedChange={(v) => setSetting("vim", v)} />}
        </SettingRow>
      </SettingSection>
    </>
  );
}

const FONT_OPTIONS = (Object.keys(FONT_PRESETS) as FontPreset[]).map((value) => ({
  value,
  label: FONT_PRESETS[value].label,
}));

/** A font picker: a preset, or "Custom…" plus a text field for any installed font. */
function FontSetting({
  label,
  description,
  preset,
  custom,
}: {
  label: string;
  description: string;
  preset: "uiFont" | "editorFont";
  custom: "uiFontCustom" | "editorFontCustom";
}) {
  const s = useSettings();
  return (
    <>
      <SettingRow label={label} description={description}>
        {(id) => (
          <SettingSelect<FontPreset>
            labelledBy={id}
            value={s[preset]}
            onValueChange={(v) => setSetting(preset, v)}
            options={FONT_OPTIONS}
          />
        )}
      </SettingRow>
      {s[preset] === "custom" && (
        <SettingRow label="Font name" description="Any font installed on this computer, e.g. Inter or Iosevka.">
          {(id) => (
            <SettingText labelledBy={id} value={s[custom]} onValueChange={(v) => setSetting(custom, v)} placeholder="Font family" />
          )}
        </SettingRow>
      )}
    </>
  );
}

export function AppearancePage() {
  const s = useSettings();
  return (
    <>
      <SettingSection title="App theme">
        <SettingRow
          label="Theme"
          description='Bars, panels and dialogs. "System" follows your operating system. Also picks the light or dark editor colours.'
        >
          {(id) => (
            <Segmented<Theme>
              labelledBy={id}
              value={s.theme}
              onValueChange={(v) => setSetting("theme", v)}
              options={[
                { value: "system", label: "System" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          )}
        </SettingRow>
      </SettingSection>

      <SettingSection title="Editor colours">
        <PalettePicker />
      </SettingSection>

      <SettingSection title="Interface">
        <FontSetting label="Interface font" description="Menus, tabs, panels and dialogs." preset="uiFont" custom="uiFontCustom" />
        <SettingRow label="Interface size" description="Scales the whole interface, including this dialog.">
          {(id) => (
            <Segmented
              labelledBy={id}
              value={String(s.uiSize)}
              onValueChange={(v) => setSetting("uiSize", Number(v))}
              options={[
                { value: "14", label: "Small" },
                { value: "16", label: "Default" },
                { value: "18", label: "Large" },
              ]}
            />
          )}
        </SettingRow>
      </SettingSection>

      <SettingSection title="Editor text">
        <FontSetting label="Editor font" description="Your notes, in the editor and in reading view." preset="editorFont" custom="editorFontCustom" />
        <SettingRow label="Font size">
          {(id) => (
            <Segmented
              labelledBy={id}
              value={String(s.fontSize)}
              onValueChange={(v) => setSetting("fontSize", Number(v))}
              options={["14", "16", "18", "20"].map((px) => ({ value: px, label: px }))}
            />
          )}
        </SettingRow>
        <SettingRow label="Line height">
          {(id) => (
            <Segmented
              labelledBy={id}
              value={String(s.lineHeight)}
              onValueChange={(v) => setSetting("lineHeight", Number(v))}
              options={[
                { value: "1.4", label: "Compact" },
                { value: "1.6", label: "Normal" },
                { value: "1.8", label: "Relaxed" },
              ]}
            />
          )}
        </SettingRow>
      </SettingSection>
    </>
  );
}

export function AccountPage() {
  const { auth } = useSyncStatus();
  const signedIn = auth.state === "signed-in" || auth.state === "offline";
  return (
    <>
      <SettingRow
        label={signedIn ? `Signed in as ${auth.user}` : "Not signed in"}
        description={signedIn ? "Your notes sync to your account." : "Sign in to sync your notes between devices."}
      >
        {() => (
          // Placeholder until the sync backend exists
          <Button variant="outline" disabled>
            {signedIn ? "Sign out" : "Sign in"}
          </Button>
        )}
      </SettingRow>
      <p className="pt-3 text-xs text-muted-foreground">Signing in arrives with the sync backend.</p>
    </>
  );
}

export function AboutPage() {
  const [version, setVersion] = useState("…");
  const [dataDir, setDataDir] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauri()) return setVersion("dev (browser)");
    getVersion().then(setVersion);
    appDataDir().then(setDataDir);
  }, []);

  return (
    <>
      <SettingRow label="Version">{() => <span className="text-sm tabular-nums">{version}</span>}</SettingRow>
      {dataDir && (
        <SettingRow label="Settings file" description={`${dataDir}/settings.json`}>
          {() => null}
        </SettingRow>
      )}
    </>
  );
}
