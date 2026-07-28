import {
  getCurrentWindow,
  LogicalSize,
  currentMonitor,
} from "@tauri-apps/api/window";

const appWindow = getCurrentWindow();

export const WINDOW_WIDTH = 520;
export const BASE_EXPANDED_HEIGHT = 390;
export const COMPACT_HEIGHT = 245;
export const TRACKER_ROW_HEIGHT = 86;
export const MAX_EXPANDED_HEIGHT_RATIO = 0.8;

export async function startWindowDrag(): Promise<void> {
  await appWindow.startDragging();
}

export async function minimizeWindow(): Promise<void> {
  await appWindow.minimize();
}

export async function hideWindow(): Promise<void> {
  await appWindow.hide();
}

export async function showWindow(): Promise<void> {
  await appWindow.show();
  await appWindow.setFocus();
}

export async function setAlwaysOnTop(enabled: boolean): Promise<void> {
  await appWindow.setAlwaysOnTop(enabled);
}

export async function isAlwaysOnTop(): Promise<boolean> {
  return appWindow.isAlwaysOnTop();
}

/**
 * Compute the desired expanded height for a given number of visible custom
 * trackers, capped at 80% of the active monitor's work area so the window never
 * grows under the taskbar or off screen.
 */
export async function computeExpandedHeight(
  visibleTrackerCount: number,
): Promise<number> {
  const desired =
    BASE_EXPANDED_HEIGHT + Math.max(0, visibleTrackerCount) * TRACKER_ROW_HEIGHT;

  try {
    const monitor = await currentMonitor();
    if (monitor) {
      const scale = monitor.scaleFactor || 1;
      const logicalHeight = monitor.size.height / scale;
      const cap = Math.floor(logicalHeight * MAX_EXPANDED_HEIGHT_RATIO);
      return Math.min(desired, cap);
    }
  } catch {
    // Fall through to the uncapped desired height.
  }

  return desired;
}

export async function setCompactWindow(compact: boolean): Promise<void> {
  const height = compact ? COMPACT_HEIGHT : BASE_EXPANDED_HEIGHT;
  await appWindow.setSize(new LogicalSize(WINDOW_WIDTH, height));
}

export async function setExpandedHeight(
  visibleTrackerCount: number,
): Promise<void> {
  const height = await computeExpandedHeight(visibleTrackerCount);
  const size = await appWindow.innerSize();
  const scale = await appWindow.scaleFactor();
  const currentWidth = Math.round(size.width / scale);
  await appWindow.setSize(new LogicalSize(currentWidth || WINDOW_WIDTH, height));
}
