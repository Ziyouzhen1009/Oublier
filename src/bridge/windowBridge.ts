import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauriRuntime } from "./mediaBridge";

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

export async function toggleMaximizeWindow(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const win = getCurrentWindow();
  await win.toggleMaximize();
  return win.isMaximized();
}

export async function isWindowMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return getCurrentWindow().isMaximized();
}

export async function closeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}

export async function startWindowDrag(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().startDragging();
}

export async function setWindowFullscreen(fullscreen: boolean): Promise<boolean> {
  if (isTauriRuntime()) {
    const win = getCurrentWindow();
    await win.setFullscreen(fullscreen);
    return win.isFullscreen();
  }

  if (fullscreen && !document.fullscreenElement) {
    await document.documentElement.requestFullscreen().catch(() => {});
    return Boolean(document.fullscreenElement);
  }
  if (!fullscreen && document.fullscreenElement) {
    await document.exitFullscreen().catch(() => {});
  }
  return Boolean(document.fullscreenElement);
}

export async function isWindowFullscreen(): Promise<boolean> {
  if (isTauriRuntime()) {
    return getCurrentWindow().isFullscreen();
  }
  return Boolean(document.fullscreenElement);
}

export async function setWindowAlwaysOnTop(pinned: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return pinned;
  const win = getCurrentWindow();
  await win.setAlwaysOnTop(pinned);
  return win.isAlwaysOnTop();
}
