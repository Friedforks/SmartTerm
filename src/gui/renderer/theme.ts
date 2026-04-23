// Theme selection + persistence. Fluent's webLightTheme and webDarkTheme ship
// a full set of design tokens that our components consume via FluentProvider.
import { webDarkTheme, webLightTheme, type Theme } from "@fluentui/react-components";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "aiterm.theme";

export function loadThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "light" || raw === "dark") return raw;
  } catch {
    // ignore
  }
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  return "dark";
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function fluentThemeFor(mode: ThemeMode): Theme {
  return mode === "light" ? webLightTheme : webDarkTheme;
}

// Xterm.js colours matched to the Fluent theme. Fluent's webDarkTheme uses a
// near-black `#292929` surface and webLightTheme uses `#ffffff`, so we pick
// readable foregrounds and cursor colours that line up with those backgrounds.
export function xtermThemeFor(mode: ThemeMode): {
  background: string;
  foreground: string;
  cursor: string;
  selectionBackground: string;
} {
  if (mode === "light") {
    return {
      background: "#ffffff",
      foreground: "#1b1b1b",
      cursor: "#0f6cbd",
      selectionBackground: "#cfe4fa",
    };
  }
  return {
    background: "#1b1b1b",
    foreground: "#f5f5f5",
    cursor: "#ffffff",
    selectionBackground: "#2b3f47",
  };
}
