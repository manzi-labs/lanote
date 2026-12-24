/**
 * Colour palettes, each with a light and a dark variant. The theme setting
 * picks the variant. They're applied as CSS variables, so switching never
 * touches CodeMirror: paletteVars for the editor, appVars for everything else.
 */

export type Colors = {
  // The editor area
  bg: string;
  fg: string;
  muted: string; // gutter numbers, quote text, dimmed markdown marks
  gutterBg: string;
  selection: string;
  activeLine: string;
  cursor: string;
  border: string;
  codeBg: string; // inline code and reading-view code blocks
  // Syntax
  comment: string;
  keyword: string;
  string: string;
  number: string; // also booleans, null and other atoms
  function: string;
  variable: string;
  type: string;
  property: string;
  operator: string;
  tag: string;
  attribute: string;
  heading: string;
  link: string;
  meta: string; // markdown marks (#, **, >), annotations, preprocessor
  invalid: string;
};

export type Palette = { label: string; light: Colors; dark: Colors };

const githubLightSyntax = {
  comment: "#59636e",
  keyword: "#cf222e",
  string: "#0a3069",
  number: "#0550ae",
  function: "#8250df",
  variable: "#1f2328",
  type: "#953800",
  property: "#0550ae",
  operator: "#cf222e",
  tag: "#116329",
  attribute: "#0550ae",
  heading: "#0550ae",
  link: "#0a3069",
  meta: "#59636e",
  invalid: "#82071e",
};

const githubDarkSyntax = {
  comment: "#8b949e",
  keyword: "#ff7b72",
  string: "#a5d6ff",
  number: "#79c0ff",
  function: "#d2a8ff",
  variable: "#e6edf3",
  type: "#ffa657",
  property: "#79c0ff",
  operator: "#ff7b72",
  tag: "#7ee787",
  attribute: "#79c0ff",
  heading: "#79c0ff",
  link: "#a5d6ff",
  meta: "#8b949e",
  invalid: "#ffa198",
};

/** The app's own colours, for the default palette. */
const appChrome = {
  bg: "var(--background)",
  fg: "var(--foreground)",
  muted: "var(--muted-foreground)",
  gutterBg: "var(--background)",
  selection: "color-mix(in oklch, var(--primary) 25%, transparent)",
  activeLine: "color-mix(in oklch, var(--muted) 50%, transparent)",
  cursor: "var(--foreground)",
  border: "var(--border)",
  codeBg: "var(--muted)",
};

export const PALETTES = {
  lanote: {
    label: "lanote",
    light: { ...appChrome, ...githubLightSyntax },
    dark: { ...appChrome, ...githubDarkSyntax },
  },
  gruvbox: {
    label: "Gruvbox",
    light: {
      bg: "#fbf1c7", fg: "#3c3836", muted: "#7c6f64", gutterBg: "#fbf1c7", selection: "#d5c4a1",
      activeLine: "#f2e5bc", cursor: "#3c3836", border: "#ebdbb2", codeBg: "#f2e5bc",
      comment: "#928374", keyword: "#9d0006", string: "#79740e", number: "#8f3f71", function: "#79740e",
      variable: "#3c3836", type: "#b57614", property: "#076678", operator: "#af3a03", tag: "#427b58",
      attribute: "#b57614", heading: "#b57614", link: "#076678", meta: "#427b58", invalid: "#9d0006",
    },
    dark: {
      bg: "#282828", fg: "#ebdbb2", muted: "#a89984", gutterBg: "#282828", selection: "#504945",
      activeLine: "#32302f", cursor: "#ebdbb2", border: "#3c3836", codeBg: "#32302f",
      comment: "#928374", keyword: "#fb4934", string: "#b8bb26", number: "#d3869b", function: "#b8bb26",
      variable: "#ebdbb2", type: "#fabd2f", property: "#83a598", operator: "#fe8019", tag: "#8ec07c",
      attribute: "#fabd2f", heading: "#fabd2f", link: "#83a598", meta: "#8ec07c", invalid: "#fb4934",
    },
  },
  "tokyo-night": {
    label: "Tokyo Night",
    light: {
      // Tokyo Night Day
      bg: "#e1e2e7", fg: "#3760bf", muted: "#6172b0", gutterBg: "#e1e2e7", selection: "#b7c1e3",
      activeLine: "#d0d5e3", cursor: "#3760bf", border: "#c4c8da", codeBg: "#d0d5e3",
      comment: "#848cb5", keyword: "#9854f1", string: "#587539", number: "#b15c00", function: "#2e7de9",
      variable: "#3760bf", type: "#07879d", property: "#387068", operator: "#006a83", tag: "#f52a65",
      attribute: "#9854f1", heading: "#2e7de9", link: "#387068", meta: "#8c6c3e", invalid: "#f52a65",
    },
    dark: {
      // Tokyo Night
      bg: "#1a1b26", fg: "#c0caf5", muted: "#737aa2", gutterBg: "#1a1b26", selection: "#283457",
      activeLine: "#292e42", cursor: "#c0caf5", border: "#292e42", codeBg: "#16161e",
      comment: "#565f89", keyword: "#bb9af7", string: "#9ece6a", number: "#ff9e64", function: "#7aa2f7",
      variable: "#c0caf5", type: "#2ac3de", property: "#73daca", operator: "#89ddff", tag: "#f7768e",
      attribute: "#bb9af7", heading: "#7aa2f7", link: "#73daca", meta: "#e0af68", invalid: "#f7768e",
    },
  },
  one: {
    label: "Atom One",
    light: {
      bg: "#fafafa", fg: "#383a42", muted: "#696c77", gutterBg: "#fafafa", selection: "#e5e5e6",
      activeLine: "#f0f0f1", cursor: "#526fff", border: "#e5e5e6", codeBg: "#f0f0f1",
      comment: "#a0a1a7", keyword: "#a626a4", string: "#50a14f", number: "#986801", function: "#4078f2",
      variable: "#e45649", type: "#c18401", property: "#e45649", operator: "#0184bc", tag: "#e45649",
      attribute: "#986801", heading: "#e45649", link: "#4078f2", meta: "#0184bc", invalid: "#ca1243",
    },
    dark: {
      bg: "#282c34", fg: "#abb2bf", muted: "#7f848e", gutterBg: "#282c34", selection: "#3e4451",
      activeLine: "#2c313c", cursor: "#528bff", border: "#3e4451", codeBg: "#21252b",
      comment: "#7f848e", keyword: "#c678dd", string: "#98c379", number: "#d19a66", function: "#61afef",
      variable: "#e06c75", type: "#e5c07b", property: "#e06c75", operator: "#56b6c2", tag: "#e06c75",
      attribute: "#d19a66", heading: "#e06c75", link: "#61afef", meta: "#56b6c2", invalid: "#f44747",
    },
  },
  github: {
    label: "GitHub",
    light: {
      bg: "#ffffff", fg: "#1f2328", muted: "#59636e", gutterBg: "#ffffff", selection: "#cce5ff",
      activeLine: "#f6f8fa", cursor: "#1f2328", border: "#d1d9e0", codeBg: "#f6f8fa",
      ...githubLightSyntax,
    },
    dark: {
      bg: "#0d1117", fg: "#e6edf3", muted: "#8b949e", gutterBg: "#0d1117", selection: "#1f3a5f",
      activeLine: "#161b22", cursor: "#e6edf3", border: "#30363d", codeBg: "#161b22",
      ...githubDarkSyntax,
    },
  },
  catppuccin: {
    label: "Catppuccin",
    light: {
      // Latte
      bg: "#eff1f5", fg: "#4c4f69", muted: "#6c6f85", gutterBg: "#eff1f5", selection: "#bcc0cc",
      activeLine: "#e6e9ef", cursor: "#dc8a78", border: "#ccd0da", codeBg: "#e6e9ef",
      comment: "#7c7f93", keyword: "#8839ef", string: "#40a02b", number: "#fe640b", function: "#1e66f5",
      variable: "#4c4f69", type: "#df8e1d", property: "#7287fd", operator: "#04a5e5", tag: "#1e66f5",
      attribute: "#df8e1d", heading: "#d20f39", link: "#7287fd", meta: "#ea76cb", invalid: "#d20f39",
    },
    dark: {
      // Mocha
      bg: "#1e1e2e", fg: "#cdd6f4", muted: "#a6adc8", gutterBg: "#1e1e2e", selection: "#45475a",
      activeLine: "#2a2b3c", cursor: "#f5e0dc", border: "#313244", codeBg: "#181825",
      comment: "#9399b2", keyword: "#cba6f7", string: "#a6e3a1", number: "#fab387", function: "#89b4fa",
      variable: "#cdd6f4", type: "#f9e2af", property: "#b4befe", operator: "#89dceb", tag: "#89b4fa",
      attribute: "#f9e2af", heading: "#f38ba8", link: "#b4befe", meta: "#f5c2e7", invalid: "#f38ba8",
    },
  },
  solarized: {
    label: "Solarized",
    light: {
      bg: "#fdf6e3", fg: "#586e75", muted: "#93a1a1", gutterBg: "#eee8d5", selection: "#e4ddc8",
      activeLine: "#eee8d5", cursor: "#586e75", border: "#eee8d5", codeBg: "#eee8d5",
      comment: "#93a1a1", keyword: "#859900", string: "#2aa198", number: "#d33682", function: "#268bd2",
      variable: "#586e75", type: "#b58900", property: "#268bd2", operator: "#859900", tag: "#268bd2",
      attribute: "#93a1a1", heading: "#cb4b16", link: "#6c71c4", meta: "#cb4b16", invalid: "#dc322f",
    },
    dark: {
      bg: "#002b36", fg: "#93a1a1", muted: "#839496", gutterBg: "#073642", selection: "#274642",
      activeLine: "#073642", cursor: "#93a1a1", border: "#073642", codeBg: "#073642",
      comment: "#657b83", keyword: "#859900", string: "#2aa198", number: "#d33682", function: "#268bd2",
      variable: "#93a1a1", type: "#b58900", property: "#268bd2", operator: "#859900", tag: "#268bd2",
      attribute: "#93a1a1", heading: "#cb4b16", link: "#6c71c4", meta: "#cb4b16", invalid: "#dc322f",
    },
  },
  nord: {
    label: "Nord",
    light: {
      // Nord has no light variant. Snow Storm background, with darker
      // accents so they're readable on it.
      bg: "#eceff4", fg: "#2e3440", muted: "#4c566a", gutterBg: "#e5e9f0", selection: "#d8dee9",
      activeLine: "#e5e9f0", cursor: "#2e3440", border: "#d8dee9", codeBg: "#e5e9f0",
      comment: "#6b7690", keyword: "#5e81ac", string: "#4c6b30", number: "#8c5b87", function: "#2f6f82",
      variable: "#2e3440", type: "#3d7a78", property: "#2f6f82", operator: "#5e81ac", tag: "#5e81ac",
      attribute: "#3d7a78", heading: "#5e81ac", link: "#2f6f82", meta: "#4c566a", invalid: "#a3454e",
    },
    dark: {
      bg: "#2e3440", fg: "#d8dee9", muted: "#7b88a1", gutterBg: "#2e3440", selection: "#434c5e",
      activeLine: "#3b4252", cursor: "#d8dee9", border: "#3b4252", codeBg: "#3b4252",
      comment: "#7b88a1", keyword: "#81a1c1", string: "#a3be8c", number: "#b48ead", function: "#88c0d0",
      variable: "#d8dee9", type: "#8fbcbb", property: "#88c0d0", operator: "#81a1c1", tag: "#81a1c1",
      attribute: "#8fbcbb", heading: "#88c0d0", link: "#88c0d0", meta: "#81a1c1", invalid: "#bf616a",
    },
  },
  "rose-pine": {
    label: "Rosé Pine",
    light: {
      // Dawn
      bg: "#faf4ed", fg: "#575279", muted: "#797593", gutterBg: "#faf4ed", selection: "#dfdad9",
      activeLine: "#f4ede8", cursor: "#575279", border: "#f2e9e1", codeBg: "#f2e9e1",
      comment: "#9893a5", keyword: "#286983", string: "#ea9d34", number: "#ea9d34", function: "#d7827e",
      variable: "#575279", type: "#56949f", property: "#56949f", operator: "#797593", tag: "#56949f",
      attribute: "#907aa9", heading: "#907aa9", link: "#907aa9", meta: "#797593", invalid: "#b4637a",
    },
    dark: {
      // Main
      bg: "#191724", fg: "#e0def4", muted: "#908caa", gutterBg: "#191724", selection: "#403d52",
      activeLine: "#21202e", cursor: "#e0def4", border: "#26233a", codeBg: "#1f1d2e",
      comment: "#6e6a86", keyword: "#31748f", string: "#f6c177", number: "#f6c177", function: "#ebbcba",
      variable: "#e0def4", type: "#9ccfd8", property: "#9ccfd8", operator: "#908caa", tag: "#9ccfd8",
      attribute: "#c4a7e7", heading: "#c4a7e7", link: "#c4a7e7", meta: "#908caa", invalid: "#eb6f92",
    },
  },
} satisfies Record<string, Palette>;

export type PaletteId = keyof typeof PALETTES;

const CHROME_VARS: Partial<Record<keyof Colors, string>> = {
  bg: "--editor-bg",
  fg: "--editor-fg",
  muted: "--editor-muted",
  gutterBg: "--editor-gutter-bg",
  selection: "--editor-selection",
  activeLine: "--editor-active-line",
  cursor: "--editor-cursor",
  border: "--editor-border",
  codeBg: "--editor-code-bg",
};

/** CSS variables for one variant: --editor-* for the editor area, --syn-* for syntax. */
export function paletteVars(colors: Colors): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(colors) as [keyof Colors, string][]) {
    vars[CHROME_VARS[key] ?? `--syn-${key}`] = value;
  }
  return vars;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `amount` (0 to 1) of the way from one #rrggbb colour to another. */
function mix(from: string, to: string, amount: number) {
  const target = channels(to);
  const mixed = channels(from).map((c, i) => Math.round(c + (target[i] - c) * amount));
  return "#" + mixed.map((c) => c.toString(16).padStart(2, "0")).join("");
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** The colour itself, or the nearest shade that's readable on all the backgrounds. */
function readable(color: string, backgrounds: string[]) {
  const end = luminance(backgrounds[0]) > 0.5 ? "#000000" : "#ffffff";
  let shade = color;
  for (let step = 1; step <= 20 && backgrounds.some((bg) => contrast(shade, bg) < 4.5); step++)
    shade = mix(color, end, step / 20);
  return shade;
}

/**
 * The app's own variables (see App.css) for a palette: bars, panels, menus and
 * dialogs. Empty for the default palette, which App.css already describes.
 */
export function appVars(id: PaletteId, dark: boolean): Record<string, string> {
  if (id === "lanote") return {};
  const c: Colors = PALETTES[id][dark ? "dark" : "light"];
  const panel = c.codeBg;
  const hover = mix(panel, c.fg, 0.08);
  const selected = mix(panel, c.fg, 0.14);
  const surfaces = [c.bg, panel, hover, selected];
  const fg = readable(c.fg, surfaces);
  const muted = readable(c.muted, [c.bg, panel, hover]);
  const primary = readable(c.heading, [c.bg, panel]);
  const border = mix(panel, c.fg, 0.16);
  return {
    "--background": c.bg,
    "--foreground": fg,
    "--card": panel,
    "--card-foreground": fg,
    "--popover": panel,
    "--popover-foreground": fg,
    "--primary": primary,
    "--primary-foreground": c.bg,
    "--secondary": hover,
    "--secondary-foreground": fg,
    "--muted": hover,
    "--muted-foreground": muted,
    "--accent": selected,
    "--accent-foreground": fg,
    "--destructive": readable(c.invalid, [c.bg, panel]),
    "--border": border,
    "--input": mix(panel, c.fg, 0.28),
    "--ring": muted,
    "--sidebar": panel,
    "--sidebar-foreground": fg,
    "--sidebar-primary": primary,
    "--sidebar-primary-foreground": c.bg,
    "--sidebar-accent": selected,
    "--sidebar-accent-foreground": fg,
    "--sidebar-border": border,
    "--sidebar-ring": muted,
  };
}
