"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
};

export default function CustomSelect({
  value,
  options,
  onChange,
  placeholder = "Selecione uma opção",
  ariaLabel,
  disabled = false,
  variant = "field"
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
  disabled?: boolean;
  variant?: "field" | "minimal";
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function moveSelection(direction: 1 | -1) {
    if (!options.length) return;
    const current = Math.max(0, options.findIndex((option) => option.value === value));
    const next = (current + direction + options.length) % options.length;
    onChange(options[next].value);
  }

  return (
    <div className={`custom-select ${variant}`} ref={rootRef}>
      <style>{`
        .custom-select{position:relative;min-width:0}
        .custom-select-trigger{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid var(--line);border-radius:9px;background:var(--surface);color:var(--ink);padding:10px 11px;text-align:left;font:700 11px var(--font-body);cursor:pointer;transition:border-color .2s,box-shadow .2s,background .2s}
        .custom-select-trigger:hover:not(:disabled){border-color:color-mix(in srgb,var(--green) 45%,var(--line));background:color-mix(in srgb,var(--green) 4%,var(--surface))}
        .custom-select-trigger:focus-visible{outline:0;border-color:var(--green);box-shadow:0 0 0 3px color-mix(in srgb,var(--green) 13%,transparent)}
        .custom-select-trigger:disabled{cursor:not-allowed;opacity:.65}
        .custom-select-trigger svg{flex-shrink:0;color:var(--green);transition:transform .2s}
        .custom-select.open .custom-select-trigger svg{transform:rotate(180deg)}
        .custom-select.minimal .custom-select-trigger{padding:0;border:0;border-radius:0;background:transparent;font-size:10px;box-shadow:none}
        .custom-select-menu{position:absolute;z-index:100;top:calc(100% + 7px);left:0;min-width:max(100%,220px);max-width:min(340px,80vw);max-height:280px;overflow-y:auto;padding:6px;border:1px solid var(--line);border-radius:11px;background:var(--surface);box-shadow:0 18px 45px rgba(10,30,23,.2);animation:selectIn .15s ease-out}
        .custom-select-option{width:100%;display:grid;grid-template-columns:1fr 18px;gap:10px;align-items:center;padding:9px 10px;border:0;border-radius:8px;background:transparent;color:var(--ink);text-align:left;cursor:pointer}
        .custom-select-option:hover,.custom-select-option.focused{background:var(--surface-soft)}
        .custom-select-option.selected{background:color-mix(in srgb,var(--green) 11%,var(--surface));color:var(--green)}
        .custom-select-option b{display:block;font-size:10px;line-height:1.35}
        .custom-select-option small{display:block;margin-top:2px;color:var(--muted);font-size:8px;line-height:1.35}
        .custom-select-option svg{color:var(--green)}
        @keyframes selectIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
      <button
        type="button"
        className="custom-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) setOpen(true);
            else moveSelection(event.key === "ArrowDown" ? 1 : -1);
          }
          if (event.key === "Escape") setOpen(false);
        }}
      >
        <span>{selected?.label || placeholder}</span>
        <ChevronDown size={14} />
      </button>
      {open && <div className="custom-select-menu" role="listbox" aria-label={ariaLabel}>
        {options.map((option) => (
          <button
            type="button"
            role="option"
            aria-selected={option.value === value}
            className={`custom-select-option ${option.value === value ? "selected" : ""}`}
            key={option.value}
            onClick={() => {
              if (option.value !== value) onChange(option.value);
              setOpen(false);
            }}
          >
            <span><b>{option.label}</b>{option.description && <small>{option.description}</small>}</span>
            {option.value === value && <Check size={13} />}
          </button>
        ))}
      </div>}
    </div>
  );
}
