import { type ReactNode, useId } from "react";
import { Switch } from "@base-ui/react/switch";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

/** One setting: label and description on the left, its control on the right. */
export function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  /** Gets the label's id, for the control's aria-labelledby. */
  children: (labelId: string) => ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="flex items-center justify-between gap-6 border-b py-3 last:border-b-0">
      <div className="min-w-0">
        <div id={labelId} className="text-sm">
          {label}
        </div>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{children(labelId)}</div>
    </div>
  );
}

export function SettingSwitch({
  checked,
  onCheckedChange,
  labelledBy,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  labelledBy: string;
  disabled?: boolean;
}) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-labelledby={labelledBy}
      disabled={disabled}
      className="relative flex h-5 w-9 items-center rounded-full bg-input p-0.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring data-[checked]:bg-primary data-[disabled]:opacity-40"
    >
      <Switch.Thumb className="size-4 rounded-full bg-background shadow transition-transform data-[checked]:translate-x-4" />
    </Switch.Root>
  );
}

/** A row of buttons where exactly one is selected (a "segmented control"). */
export function Segmented<T extends string>({
  value,
  onValueChange,
  options,
  labelledBy,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: { value: T; label: string }[];
  labelledBy: string;
}) {
  return (
    <ToggleGroup
      value={[value]}
      // A toggle group allows "nothing selected"; a setting always has a value.
      onValueChange={(values) => values.length > 0 && onValueChange(values[0] as T)}
      aria-labelledby={labelledBy}
      className="flex border"
    >
      {options.map((o) => (
        <Toggle
          key={o.value}
          value={o.value}
          className="h-7 px-3 text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
        >
          {o.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/** A heading that groups rows on a long page. */
export function SettingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4">
      <h3 className="mt-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

/**
 * A drop-down. A native <select>: accessible, keyboard-friendly and with the
 * platform's own picker on phones, for free.
 */
export function SettingSelect<T extends string>({
  value,
  onValueChange,
  options,
  labelledBy,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: { value: T; label: string }[];
  labelledBy: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onValueChange(e.target.value as T)}
      aria-labelledby={labelledBy}
      className="h-7 border bg-background px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function SettingText({
  value,
  onValueChange,
  labelledBy,
  placeholder,
}: {
  value: string;
  onValueChange: (value: string) => void;
  labelledBy: string;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      aria-labelledby={labelledBy}
      placeholder={placeholder}
      spellCheck={false}
      className="h-7 w-48 border bg-background px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
    />
  );
}
