import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauriRuntime } from "./mediaBridge";

export type WindowShellMode = "widget" | "player" | "pip" | "audiomini";

export async function setWindowShellMode(
  mode: WindowShellMode,
  pinned = false
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_window_shell_mode", { mode, pinned });
}

export type WindowResizeDirection =
  | "East"
  | "North"
  | "NorthEast"
  | "NorthWest"
  | "South"
  | "SouthEast"
  | "SouthWest"
  | "West";

export interface WindowSizeState {
  maximized: boolean;
  fullscreen: boolean;
}

export async function showAndFocusWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  const win = getCurrentWindow();
  await win.show();
  await win.unminimize();
  await win.setFocus();
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeWindow(): Promise<WindowSizeState> {
  if (!isTauriRuntime()) {
    return { maximized: false, fullscreen: false };
  }
  const win = getCurrentWindow();

  // On Windows, toggling maximize while in fullscreen is a no-op — exit fullscreen first
  if (await win.isFullscreen()) {
    await win.setFullscreen(false);
    return {
      maximized: await win.isMaximized(),
      fullscreen: false,
    };
  }

  if (await win.isMaximized()) {
    await win.unmaximize();
  } else {
    await win.maximize();
  }

  return {
    maximized: await win.isMaximized(),
    fullscreen: await win.isFullscreen(),
  };
}

export async function readWindowSizeState(): Promise<WindowSizeState> {
  if (!isTauriRuntime()) {
    return {
      maximized: false,
      fullscreen: Boolean(document.fullscreenElement),
    };
  }
  const win = getCurrentWindow();
  const [maximized, fullscreen] = await Promise.all([
    win.isMaximized(),
    win.isFullscreen(),
  ]);
  return { maximized, fullscreen };
}

export async function subscribeWindowSizeState(
  onChange: (state: WindowSizeState) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  const win = getCurrentWindow();
  let timerId: number | null = null;
  let lastState: WindowSizeState | null = null;

  const queryState = async () => {
    try {
      const state = await readWindowSizeState();
      if (
        !lastState ||
        lastState.maximized !== state.maximized ||
        lastState.fullscreen !== state.fullscreen
      ) {
        lastState = state;
        onChange(state);
      }
    } catch {
      // Ignore transient resize query errors
    }
  };

  // Coalesce high-frequency resize events to avoid flooding IPC during live edge resizing
  const unlisten = await win.onResized(() => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
    timerId = window.setTimeout(() => {
      timerId = null;
      void queryState();
    }, 80);
  });

  return () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
    unlisten();
  };
}

export async function closeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}

export async function startWindowDrag(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().startDragging();
}

const INTERACTIVE_TARGET_SELECTOR =
  "button, a, input, textarea, select, [data-no-drag='true']";

export function isInteractiveDragTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(INTERACTIVE_TARGET_SELECTOR));
}

export async function startWindowResize(direction: WindowResizeDirection): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().startResizeDragging(direction);
}

export async function setWindowFullscreen(fullscreen: boolean): Promise<WindowSizeState> {
  if (isTauriRuntime()) {
    const win = getCurrentWindow();
    await win.setFullscreen(fullscreen);
    return readWindowSizeState();
  }

  if (fullscreen && !document.fullscreenElement) {
    await document.documentElement.requestFullscreen().catch(() => {});
  } else if (!fullscreen && document.fullscreenElement) {
    await document.exitFullscreen().catch(() => {});
  }
  return {
    maximized: false,
    fullscreen: Boolean(document.fullscreenElement),
  };
}

export async function setWindowAlwaysOnTop(pinned: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return pinned;
  const win = getCurrentWindow();
  await win.setAlwaysOnTop(pinned);
  return win.isAlwaysOnTop();
}
