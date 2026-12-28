"use client";

import { useEffect } from "react";

/**
 * Хук для установки обработчика beforeunload при наличии несохранённых данных.
 * @param active Флаг активности компонента (например, isOpen модалки).
 * При изменении на false или unmount обработчик автоматически удаляется.
 */
export function useBeforeUnloadWhenDirty(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active]);
}
