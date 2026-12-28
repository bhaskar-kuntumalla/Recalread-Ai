"use client";

import { Globe } from "lucide-react";
import LanguageSelector from "./LanguageSelector";
import { getLanguageLabel } from "@/lib/languages";

export default function ModuleLanguageBar({
  value,
  onChange,
  label = "AI output language",
  note,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  note?: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-3">
      <div className="mb-2 flex items-center gap-2 text-[11px] text-[var(--muted)]">
        <Globe size={13} className="text-orange-700 dark:text-orange-300" />
        <span>{label}</span>
        <span className="ml-auto text-[10px] text-[var(--muted)]">Current: {getLanguageLabel(value)}</span>
      </div>
      <LanguageSelector value={value} onChange={onChange} compact includeSameAsInput />
      {note && <p className="mt-2 text-[10px] text-[var(--muted)]">{note}</p>}
    </div>
  );
}
