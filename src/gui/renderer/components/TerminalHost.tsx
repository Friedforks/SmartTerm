// Thin React wrapper around xterm.js. One <TerminalHost> per tab lives in the
// terminal stack; only the active one is visible. We never unmount inactive
// hosts because we want the scrollback to persist when the user switches tabs.
import { useEffect, useMemo, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { aiterm } from "../bridge";
import { withNerdFontFallbacks, type TerminalFontSettings } from "../storage";
import { xtermThemeFor, type ThemeMode } from "../theme";

interface Props {
  tabId: string;
  active: boolean;
  font: TerminalFontSettings;
  themeMode: ThemeMode;
  layoutVersion: number;
  onUnmount?: (tabId: string) => void;
}

interface TerminalBinding {
  terminal: Terminal;
  fitAddon: FitAddon;
  dataDispose?: { dispose: () => void };
}

export function TerminalHost({ tabId, active, font, themeMode, layoutVersion, onUnmount }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bindingRef = useRef<TerminalBinding | null>(null);

  // Memoise a stable unsubscribe handle for the terminal:data / terminal:exit streams.
  const pendingWrites = useRef<string[]>([]);

  useEffect(() => {
    if (!containerRef.current) return;

    const terminal = new Terminal({
      cursorBlink: true,
      convertEol: true,
      fontFamily: withNerdFontFallbacks(font.fontFamily),
      fontSize: font.fontSize,
      lineHeight: font.lineHeight,
      theme: xtermThemeFor(themeMode),
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(containerRef.current);

    const dataDispose = terminal.onData((data) => {
      aiterm.writeTerminal(tabId, data);
    });

    bindingRef.current = { terminal, fitAddon, dataDispose };

    // Flush any output that arrived while xterm was mid-init.
    if (pendingWrites.current.length > 0) {
      for (const chunk of pendingWrites.current) {
        terminal.write(chunk);
      }
      pendingWrites.current = [];
    }

    // Defer fit until the element has real dimensions.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      applyWrap(font);
    }));

    const unsubData = aiterm.onTerminalData((event) => {
      if (event.tabId !== tabId) return;
      const binding = bindingRef.current;
      if (!binding) {
        pendingWrites.current.push(event.data);
        return;
      }
      binding.terminal.write(event.data);
    });

    const unsubExit = aiterm.onTerminalExit((event) => {
      if (event.tabId !== tabId) return;
      const binding = bindingRef.current;
      if (!binding) return;
      binding.terminal.write("\r\n\x1b[90m[session ended]\x1b[0m\r\n");
    });

    const resizeHandler = () => applyWrap(font);
    window.addEventListener("resize", resizeHandler);

    const resizeObserver = new ResizeObserver(() => {
      if (!active) return;
      applyWrap(font);
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      unsubData();
      unsubExit();
      window.removeEventListener("resize", resizeHandler);
      resizeObserver.disconnect();
      try { dataDispose.dispose(); } catch { /* ignore */ }
      try { terminal.dispose(); } catch { /* ignore */ }
      bindingRef.current = null;
      onUnmount?.(tabId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId]);

  // Theme / font changes — patch the live terminal without re-mounting.
  useEffect(() => {
    const binding = bindingRef.current;
    if (!binding) return;
    binding.terminal.options.fontFamily = withNerdFontFallbacks(font.fontFamily);
    binding.terminal.options.fontSize = font.fontSize;
    binding.terminal.options.lineHeight = font.lineHeight;
    binding.terminal.options.theme = xtermThemeFor(themeMode);
    applyWrap(font);
  }, [font.fontFamily, font.fontSize, font.lineHeight, font.lineWrap, font.unwrapCols, themeMode]);

  // Tab activation — when this host becomes active we refit and focus.
  useEffect(() => {
    if (!active) return;
    const binding = bindingRef.current;
    if (!binding) return;
    scheduleFit(font);
    try { binding.terminal.focus(); } catch { /* ignore */ }
    // Signal main process to (no-op) mark the tab ready — also nudges fit once layout is stable.
    setTimeout(() => aiterm.terminalReady(tabId), 120);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Panel folding/unfolding changes available width. Retry a few times so
  // xterm measures after the CSS grid transition has finished.
  useEffect(() => {
    if (!active) return;
    scheduleFit(font);
    const timers = [80, 190, 280].map((ms) => window.setTimeout(() => applyWrap(font), ms));
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutVersion, active]);

  function scheduleFit(f: TerminalFontSettings) {
    requestAnimationFrame(() => requestAnimationFrame(() => applyWrap(f)));
  }

  function applyWrap(f: TerminalFontSettings) {
    const binding = bindingRef.current;
    const element = containerRef.current;
    if (!binding || !element) return;
    try {
      if (f.lineWrap) {
        element.classList.remove("unwrapped");
        binding.fitAddon.fit();
      } else {
        element.classList.add("unwrapped");
        const proposed = binding.fitAddon.proposeDimensions();
        const rows = proposed && Number.isFinite(proposed.rows) && proposed.rows > 0 ? proposed.rows : binding.terminal.rows || 24;
        const cols = Math.max(80, Math.floor(f.unwrapCols) || 240);
        binding.terminal.resize(cols, rows);
      }
      aiterm.resizeTerminal(tabId, binding.terminal.cols, binding.terminal.rows);
    } catch {
      // fit() can throw on pre-layout; ignore and let the rAF cycle retry.
    }
  }

  const style = useMemo<React.CSSProperties>(() => ({
    position: "absolute",
    inset: 0,
    display: active ? "block" : "none",
  }), [active]);

  return <div className="tab-terminal" data-tab-id={tabId} style={style} ref={containerRef} />;
}
