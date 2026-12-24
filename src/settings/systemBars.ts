type SystemBars = { setColors: (top: string, bottom: string, dark: boolean) => void };

/** A CSS variable's colour as #rrggbb, whatever format it's written in. */
function hexColor(name: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d")!;
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name);
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
}

/**
 * Android draws the strips behind the clock and the navigation bar itself.
 * Match them to the header above the note and the status bar below it.
 * MainActivity.kt provides window.SystemBars; elsewhere there isn't one.
 */
export function colorSystemBars(dark: boolean) {
  const bars = (window as { SystemBars?: SystemBars }).SystemBars;
  bars?.setColors(hexColor("--background"), hexColor("--sidebar"), dark);
}
