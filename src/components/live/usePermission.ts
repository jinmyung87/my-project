"use client";

import { useSyncExternalStore } from "react";
import { notificationSupport, requestNotifyPermission, type NotifyPermission } from "./notify";

const listeners = new Set<() => void>();
let permStatus: PermissionStatus | null = null;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!permStatus && typeof navigator !== "undefined" && navigator.permissions?.query) {
    navigator.permissions
      .query({ name: "notifications" as PermissionName })
      .then((s) => {
        permStatus = s;
        s.onchange = () => listeners.forEach((l) => l());
      })
      .catch(() => {});
  }
  return () => {
    listeners.delete(cb);
  };
}

/** Notification permission, hydration-safe ("default" during SSR/hydration). */
export function useNotifyPermission(): NotifyPermission {
  return useSyncExternalStore(subscribe, notificationSupport, () => "default" as NotifyPermission);
}

/** Ask for permission (call from a click handler) and notify subscribers. */
export async function askPermission(): Promise<NotifyPermission> {
  const p = await requestNotifyPermission();
  listeners.forEach((l) => l());
  return p;
}
