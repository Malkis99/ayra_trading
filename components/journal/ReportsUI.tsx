"use client";
import React, { useCallback, useRef, useState } from "react";
import { Download } from "lucide-react";
import { useOutsideClose } from "@/components/ui/forms/popover";
import ui from "./ReportsUI.module.css";

export function ReportSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${ui.control} ${ui.select} ${props.className || ""}`} />;
}
export function ReportDisclosure({
  label,
  triggerLabel,
  variant = "control",
  closeOnOutside = true,
  children,
  className,
  ...props
}: Omit<React.DetailsHTMLAttributes<HTMLDetailsElement>, "onToggle"> & {
  label: React.ReactNode;
  triggerLabel?: string;
  variant?: "control" | "plain";
  closeOnOutside?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null),
    [open, setOpen] = useState(false);
  const close = useCallback(() => {
    if (ref.current) ref.current.open = false;
    setOpen(false);
  }, []);
  useOutsideClose([ref], open && closeOnOutside, close);
  return (
    <details
      {...props}
      ref={ref}
      className={`${ui.disclosure} ${className || ""}`}
      onBlur={(e) => {
        if (closeOnOutside && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          close();
      }}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && ref.current?.open) {
          e.preventDefault();
          e.stopPropagation();
          close();
          ref.current.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        data-report-control="true"
        aria-label={triggerLabel}
        className={`${ui.control} ${ui.chevron} ${variant === "plain" ? ui.plain : ""}`}
      >
        {label}
      </summary>
      {children}
    </details>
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
