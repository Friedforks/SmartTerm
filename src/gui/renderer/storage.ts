// Small typed helpers around localStorage for the renderer.
//
// All keys live under the "aiterm." prefix to stay namespaced alongside the
// existing legacy renderer keys (terminalFontFamily, chatsWidth, etc.).

export interface TerminalFontSettings {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  lineWrap: boolean;
  unwrapCols: number;
}

export const DEFAULT_TERMINAL_FONT: TerminalFontSettings = {
  fontFamily: 'Menlo, Monaco, "Courier New", monospace',
  fontSize: 13,
  lineHeight: 1.1,
  lineWrap: true,
  unwrapCols: 240,
};

function readString(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function readNumber(key: string, fallback: number): number {
  const raw = readString(key, "");
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function readBool(key: string, fallback: boolean): boolean {
  const raw = readString(key, "");
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fallback;
}

function writeString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export function loadTerminalFontSettings(): TerminalFontSettings {
  return {
    fontFamily: readString("aiterm.terminalFontFamily", DEFAULT_TERMINAL_FONT.fontFamily),
    fontSize: readNumber("aiterm.terminalFontSize", DEFAULT_TERMINAL_FONT.fontSize),
    lineHeight: readNumber("aiterm.terminalLineHeight", DEFAULT_TERMINAL_FONT.lineHeight),
    lineWrap: readBool("aiterm.terminalLineWrap", DEFAULT_TERMINAL_FONT.lineWrap),
    unwrapCols: readNumber("aiterm.terminalUnwrapCols", DEFAULT_TERMINAL_FONT.unwrapCols),
  };
}

export function saveTerminalFontSettings(settings: TerminalFontSettings): void {
  writeString("aiterm.terminalFontFamily", settings.fontFamily);
  writeString("aiterm.terminalFontSize", String(settings.fontSize));
  writeString("aiterm.terminalLineHeight", String(settings.lineHeight));
  writeString("aiterm.terminalLineWrap", settings.lineWrap ? "true" : "false");
  writeString("aiterm.terminalUnwrapCols", String(settings.unwrapCols));
}

export function loadPanelWidths(): {
  chatsWidth: number;
  chatWidth: number;
  sidebarCollapsed: boolean;
  terminalCollapsed: boolean;
  chatCollapsed: boolean;
} {
  return {
    chatsWidth: clampNumber(readNumber("aiterm.chatsWidth", 220), 160, 500, 220),
    chatWidth: clampNumber(readNumber("aiterm.chatWidth", 400), 320, 720, 400),
    sidebarCollapsed: readBool("aiterm.sidebarCollapsed", false),
    terminalCollapsed: false,
    chatCollapsed: readBool("aiterm.chatCollapsed", false),
  };
}

export function saveChatsWidth(px: number): void {
  writeString("aiterm.chatsWidth", String(Math.round(px)));
}

export function saveChatWidth(px: number): void {
  writeString("aiterm.chatWidth", String(Math.round(px)));
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  writeString("aiterm.sidebarCollapsed", collapsed ? "true" : "false");
}

export function saveTerminalCollapsed(collapsed: boolean): void {
  writeString("aiterm.terminalCollapsed", collapsed ? "true" : "false");
}

export function saveChatCollapsed(collapsed: boolean): void {
  writeString("aiterm.chatCollapsed", collapsed ? "true" : "false");
}

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

// Powerline / Nerd-Font glyphs (  ±   etc.) aren't in Menlo / SF Mono /
// Fira Code. We bundle a symbols-only Nerd Font (registered in styles.css
// as "AiTerm Nerd Symbols") so these glyphs render on ANY machine, then
// also list common system-installed Nerd Font families as additional
// fallbacks. Safe to append even if the user's stack already mentions one.
const NERD_FONT_FALLBACKS = [
  '"AiTerm Nerd Symbols"',
  '"MesloLGS NF"',
  '"JetBrainsMono Nerd Font Mono"',
  '"JetBrainsMono Nerd Font"',
  '"JetBrainsMonoNL Nerd Font Mono"',
  '"JetBrainsMonoNL Nerd Font"',
  '"Hack Nerd Font Mono"',
  '"Hack Nerd Font"',
  '"FiraCode Nerd Font Mono"',
  '"FiraCode Nerd Font"',
  '"SauceCodePro Nerd Font Mono"',
  '"SauceCodePro Nerd Font"',
  '"Symbols Nerd Font Mono"',
  '"Symbols Nerd Font"',
  '"Apple Color Emoji"',
].join(", ");

export function withNerdFontFallbacks(fontFamily: string): string {
  const trimmed = fontFamily.trim().replace(/,\s*$/, "");
  return `${trimmed}, ${NERD_FONT_FALLBACKS}`;
}
