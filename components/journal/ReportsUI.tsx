"use client";
import React, { useCallback, useId, useRef, useState } from "react";
import { Download } from "lucide-react";
import { useOutsideClose, usePlacement } from "@/components/ui/forms/popover";
import ui from "./ReportsUI.module.css";

export function ReportSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${ui.control} ${ui.select} ${props.className || ""}`} />;
}
export function ReportDisclosure({
  label,
  triggerLabel,
  variant = "control",
  closeOnOutside = true,
  popupSide,
  popupMinWidth = 220,
  children,
  className,
  ...props
}: Omit<React.HTMLAttributes<HTMLElement>, "onToggle"> & {
  label: React.ReactNode;
  triggerLabel?: string;
  variant?: "control" | "plain";
  closeOnOutside?: boolean;
  popupSide?: "above";
  popupMinWidth?: number;
}) {
  const ref = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    native = useRef<HTMLDetailsElement>(null),
    panelId = useId(),
    [open, setOpen] = useState(false);
  const placement = usePlacement(trigger, open && popupSide === "above", popupMinWidth, 280, "above");
  const close = useCallback(() => setOpen(false), []);
  useOutsideClose([ref], open && closeOnOutside && variant === "control", close);
  const triggerClass = `${ui.control} ${ui.chevron} ${variant === "plain" ? ui.plain : ""}`;
  // Plain explanatory sections retain native disclosure semantics. Interactive
  // filters avoid closing native details during the browser's focus transfer:
  // that sequence crashes the renderer in Chromium and Opera.
  if (variant === "plain")
    return (
      <details
        {...props}
        ref={native}
        className={`${ui.disclosure} ${className || ""}`}
        onKeyDown={(e) => {
          if (e.key === "Escape" && native.current?.open) {
            e.preventDefault();
            e.stopPropagation();
            native.current.open = false;
            native.current.querySelector("summary")?.focus();
          }
        }}
      >
        <summary data-report-control="true" aria-label={triggerLabel} className={triggerClass}>
          {label}
        </summary>
        {children}
      </details>
    );
  return (
    <div
      {...props}
      ref={ref}
      className={`${ui.disclosure} ${className || ""}`}
      onBlur={(e) => {
        if (closeOnOutside && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          close();
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        data-report-control="true"
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-controls={panelId}
        className={triggerClass}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </button>
      <div
        id={panelId}
        hidden={!open}
        className={popupSide ? ui.floatingPanel : undefined}
        style={popupSide ? placement ?? { visibility: "hidden" } : undefined}
      >
        {children}
      </div>
    </div>
  );
}

export type ReportExportChoice = { label: string; disabled: boolean; onClick: () => void };
export function ReportExportAction({
  label,
  choices,
}: {
  label: string;
  choices: ReportExportChoice[];
}) {
  const ref = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    [open, setOpen] = useState(false);
  const disabled = choices.every((choice) => choice.disabled),
    close = useCallback(() => setOpen(false), []);
  useOutsideClose([ref], open, close);
  return (
    <div
      ref={ref}
      className={ui.export}
      data-testid="reports-export"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          close();
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={`${ui.action} ${ui.chevron}`}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? "reports-export-options" : undefined}
        aria-label={label}
        onClick={() => setOpen((old) => !old)}
      >
        <Download size={14} aria-hidden="true" />
        {label}
      </button>
      {open && (
        <div
          id="reports-export-options"
          className={`${ui.popup} ${ui.exportOptions}`}
          role="group"
          aria-label={label}
        >
          {choices.map((choice) => (
            <button
              type="button"
              className={ui.option}
              key={choice.label}
              disabled={choice.disabled}
              onClick={() => {
                close();
                choice.onClick();
                trigger.current?.focus();
              }}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function ReportEmpty({
  title,
  description,
  resetLabel,
  onReset,
}: {
  title: string;
  description: string;
  resetLabel?: string;
  onReset?: () => void;
}) {
  return (
    <div className={ui.empty} role="status" data-testid="reports-empty">
      <p>{title}</p>
      <p>{description}</p>
      {onReset && (
        <button type="button" className={ui.action} onClick={onReset}>
          {resetLabel}
        </button>
      )}
    </div>
  );
}
export const reportActionClass = ui.action;

export function ReportPopup({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`${ui.popup} ${className || ""}`} />;
}
