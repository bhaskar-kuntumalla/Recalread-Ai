"use client";

import { useMemo, useState } from "react";
import { Languages, Search, ChevronDown } from "lucide-react";
import { ALL_LANGUAGES, getLanguageById, getLanguageLabel } from "@/lib/languages";

export default function LanguageSelector({
  value,
  onChange,
  label = "Language",
  includeAuto = false,
  includeSameAsInput = false,
  compact = false,
}: {
  value: string;
  onChange: (id: string) => void;
  label?: string;
  includeAuto?: boolean;
  includeSameAsInput?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const options = useMemo(() => {
    const base = [
      ...(includeAuto ? [{ id: "auto", label: "Auto detect", description: "Automatically match your language" }] : []),
      ...(includeSameAsInput ? [{ id: "same_as_input", label: "Same as input", description: "Match the input language" }] : []),
      ...ALL_LANGUAGES.map((l) => ({ id: l.id, label: l.label, description: l.description || (l.kind === "mixed" ? "Mixed language" : "Native language") })),
    ];
    const query = q.trim().toLowerCase();
    if (!query) return base;
    return base.filter((o) => o.label.toLowerCase().includes(query) || (o.description || "").toLowerCase().includes(query));
  }, [q, includeAuto, includeSameAsInput]);

  const selected = getLanguageById(value);
  const selectedLabel = selected?.label || getLanguageLabel(value);

  return (
    <div className="relative">
      {!compact && <p className="mb-2 text-xs text-[var(--muted)]">{label}</p>}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-left text-sm text-[var(--foreground)] hover:bg-[var(--surface-elevated)]"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Languages size={14} className="shrink-0 text-orange-700 dark:text-orange-300" />
          <span className="truncate">{selectedLabel}</span>
          {selected?.kind === "mixed" && <span className="rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] text-orange-700 dark:text-orange-300">Mixed</span>}
        </span>
        <ChevronDown size={14} className="shrink-0 text-[var(--muted)]" />
      </button>

      {open && (
        <div className="absolute z-30 mt-2 w-full min-w-[260px] rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-2 shadow-2xl">
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2">
            <Search size={13} className="text-[var(--muted)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search languages..." className="w-full bg-transparent text-xs outline-none placeholder:text-[var(--muted)]/75" />
          </div>
          <div className="max-h-64 overflow-y-auto">
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => { onChange(o.id); setOpen(false); setQ(""); }}
                className={`flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-[var(--surface-elevated)] ${value === o.id ? "bg-orange-500/10" : ""}`}
              >
                <div className="min-w-0">
                  <p className={`text-sm ${value === o.id ? "text-orange-700 dark:text-orange-200" : "text-[var(--foreground)]"}`}>{o.label}</p>
                  {o.description && <p className="truncate text-[11px] text-[var(--muted)]">{o.description}</p>}
                </div>
                {value === o.id && <span className="mt-1 text-[10px] text-orange-700 dark:text-orange-300">Selected</span>}
              </button>
            ))}
            {options.length === 0 && <p className="px-3 py-4 text-xs text-[var(--muted)]">No languages found.</p>}
          </div>
          <p className="mt-2 px-1 text-[10px] text-[var(--muted)]/80">UI preference only. Real translation/detection needs backend/AI integration.</p>
        </div>
      )}
    </div>
  );
}
