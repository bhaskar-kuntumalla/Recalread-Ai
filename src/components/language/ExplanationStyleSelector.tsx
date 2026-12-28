"use client";

import { EXPLANATION_STYLES, ExplanationStyle } from "@/lib/languages";

export default function ExplanationStyleSelector({
  value,
  onChange,
  label = "Explanation style",
}: {
  value: ExplanationStyle;
  onChange: (v: ExplanationStyle) => void;
  label?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs text-[var(--muted)]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as ExplanationStyle)}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none focus:border-orange-500/50"
      >
        {EXPLANATION_STYLES.map((s) => (
          <option key={s.id} value={s.id}>{s.label}</option>
        ))}
      </select>
      <p className="mt-2 text-[11px] text-[var(--muted)]">{EXPLANATION_STYLES.find((s) => s.id === value)?.description}</p>
    </label>
  );
}
