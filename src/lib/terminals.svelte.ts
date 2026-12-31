/** xterm.js instances. They live here, not in the cards, so changing tabs never ends them. */
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { IMarker } from '@xterm/xterm';
import { SvelteMap } from 'svelte/reactivity';
import { api, asError } from './api';
import { t } from './i18n.svelte';
import { FONT, terminalTheme } from './theme';

/** Marks the terminals that belong to no tab: `global|number`, plus the repository they start in, if any. */
const GLOBAL = 'global|';

interface Session {
  repo: string | null;
  element: HTMLElement;
  terminal: Terminal;
  fit: FitAddon;
  alive: boolean;
}

/** A click selects a command with its output, as in Warp. A command starts where Enter was pressed. */
function selectBlocks(element: HTMLElement, terminal: Terminal) {
  let marks: IMarker[] = [];
  const full = () => terminal.buffer.active.type === 'alternate' || terminal.modes.mouseTrackingMode !== 'none';
  let down: { x: number; y: number } | null = null;

  element.addEventListener('mousedown', (e) => (down = e.button === 0 && !e.shiftKey && !e.altKey && !e.metaKey && !terminal.hasSelection() ? { x: e.clientX, y: e.clientY } : null), true);
  element.addEventListener('mouseup', (e) => {
    const from = down;
    down = null;
    if (!from || e.detail !== 1 || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 3 || full()) return;
    const screen = element.querySelector('.xterm-screen')?.getBoundingClientRect();
    if (!screen) return;
    const buffer = terminal.buffer.active;
    const line = buffer.viewportY + Math.floor((e.clientY - screen.top) / (screen.height / terminal.rows));
    const starts = marks.map((m) => m.line).filter((l) => l >= 0);
    const i = starts.findLastIndex((l) => l <= line);
    if (i < 0) return;
    // Up to the next command, or to the prompt that is waiting.
    let end = (starts[i + 1] ?? buffer.baseY + buffer.cursorY) - 1;
    while (end > starts[i] && !buffer.getLine(end)?.translateToString(true).trim()) end--;
    if (line > end) return;
    terminal.selectLines(starts[i], end);
  });

  return {
    mark() {
      if (full()) return;
      const buffer = terminal.buffer.active;
      // A long command takes several rows; the block starts in the first one.
      let up = 0;
      while (buffer.getLine(buffer.baseY + buffer.cursorY - up)?.isWrapped) up++;
      marks = marks.filter((m) => m.line >= 0);
      marks.push(terminal.registerMarker(-up));
    },
  };
}

class Terminals {
  #sessions = new SvelteMap<string, Session>();
  #fontSize = 13;

  id = (tab: string, repo: string) => `${tab}|${repo}`;
  globalId = (n: number, repo?: string) => GLOBAL + n + (repo ? `|${repo}` : '');
  /** Number of a terminal without a tab. */
  number = (id: string) => parseInt(id.slice(GLOBAL.length));
  /** Folder it starts in; `null` is the user's. */
  repo = (id: string) => id.slice(id.startsWith(GLOBAL) ? id.indexOf('|', GLOBAL.length) + 1 || id.length : id.indexOf('|') + 1) || null;
  has = (id: string) => this.#sessions.has(id);
  ids = () => [...this.#sessions.keys()];

  /** Shows a terminal inside `host`, starting it the first time. Returns how to take it out. */
  attach(id: string, host: HTMLElement, onError: (error: unknown) => void): () => void {
    let session = this.#sessions.get(id);
    if (session) {
      host.append(session.element);
    } else {
      session = this.#create(id, host);
      this.#sessions.set(id, session);
    }
    const { fit, terminal } = session;
    const resize = () => {
      if (host.clientWidth > 20 && host.clientHeight > 20) fit.fit();
    };
    resize();
    if (!session.alive) void this.#open(id, session, onError);
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    terminal.focus();
    return () => {
      observer.disconnect();
      if (session.element.parentElement === host) session.element.remove();
    };
  }

  #create(id: string, host: HTMLElement): Session {
    const element = document.createElement('div');
    element.className = 'terminal-host';
    host.append(element);
    const terminal = new Terminal({
      fontFamily: FONT,
      fontSize: this.#fontSize - 1,
      lineHeight: 1.2,
      cursorBlink: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      scrollback: 10000,
      macOptionIsMeta: false,
      theme: terminalTheme(),
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(element);
    const session: Session = { repo: this.repo(id), element, terminal, fit, alive: false };
    const blocks = selectBlocks(element, terminal);
    terminal.onData((data) => {
      if (data === '\r' && session.alive) blocks.mark();
      if (session.alive) void api.writeTerminal(id, data);
      else if (data === '\r') void this.#open(id, session, () => {});
    });
    terminal.onResize(({ cols, rows }) => {
      if (session.alive) void api.resizeTerminal(id, cols, rows);
    });
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type === 'keydown' && event.metaKey && event.key === 'k') {
        terminal.clear();
        return false;
      }
      return true;
    });
    return session;
  }

  async #open(id: string, session: Session, onError: (error: unknown) => void) {
    session.alive = true;
    const { terminal } = session;
    try {
      await api.openTerminal(id, session.repo, terminal.cols, terminal.rows, (bytes) => {
        // The reader waits for this confirmation when too much output is pending.
        terminal.write(bytes, () => void api.drawnTerminal(id, bytes.length));
      });
    } catch (error) {
      session.alive = false;
      terminal.writeln(asError(error).detail);
      onError(error);
    }
  }

  ended(id: string) {
    const session = this.#sessions.get(id);
    if (!session) return;
    session.alive = false;
    session.terminal.write(`\r\n\x1b[2m${t('terminalEnded')}\x1b[0m\r\n`);
  }

  async close(ids: string[]) {
    for (const id of ids) {
      this.#sessions.get(id)?.terminal.dispose();
      this.#sessions.get(id)?.element.remove();
      this.#sessions.delete(id);
    }
    await api.closeTerminals(ids);
  }

  restyle(fontSize: number) {
    this.#fontSize = fontSize;
    for (const { terminal, fit, element } of this.#sessions.values()) {
      terminal.options.theme = terminalTheme();
      terminal.options.fontSize = fontSize - 1;
      if (element.isConnected) fit.fit();
    }
  }
}

export const terminals = new Terminals();
