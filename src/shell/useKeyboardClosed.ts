import { useEffect } from "react";
import { useNotes } from "@/notes/useNotes";

/** Shorter than any phone keyboard, taller than a browser bar sliding away. */
const MIN_KEYBOARD = 120;

/** Runs when the on-screen keyboard closes. The window shrinks while it's open. */
export function useKeyboardClosed(onClose: () => void) {
  const { mobile } = useNotes().registry;
  useEffect(() => {
    if (!mobile) return;
    let width = window.innerWidth;
    let lowest = window.innerHeight;
    const onResize = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth; // rotated: start over
        lowest = window.innerHeight;
      } else if (window.innerHeight - lowest > MIN_KEYBOARD) {
        lowest = window.innerHeight;
        onClose();
      } else lowest = Math.min(lowest, window.innerHeight);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [mobile, onClose]);
}
