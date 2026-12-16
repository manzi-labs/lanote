import { useCallback, useSyncExternalStore } from "react";

/** true while the CSS media query matches; re-renders when that changes. */
export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

/** Tailwind's `md` breakpoint. Keep the two in sync. */
export const useIsDesktop = () => useMediaQuery("(min-width: 768px)");
