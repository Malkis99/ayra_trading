import { useSyncExternalStore } from "react";

/**
 * Q4.7-Б1: this tab is erasing its copy of the account it has just deleted — from the sign-out that the erase needs (a
 * deleted account must not stay the active space) until the person is sent to the sign-in screen. Meanwhile the shell
 * neither sends the now-guest tab to /login nor shows the app: it keeps «do not close the page» on screen, so the sign-in
 * screen never appears before the device's copy is gone. Set by the delete dialog; cleared by the shell once the tab is on
 * /login (or by the dialog when it does not get there).
 */
let running = false;
const listeners = new Set<() => void>();

export function setLocalEraseRunning(next: boolean) {
  if (running === next) return;
  running = next;
  listeners.forEach((notify) => notify());
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

export const useLocalEraseRunning = () => useSyncExternalStore(subscribe, () => running, () => false);
