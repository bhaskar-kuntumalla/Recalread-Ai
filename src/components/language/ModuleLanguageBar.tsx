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
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <div className="mb-2 flex items-center gap-2 text-[11px] text-gray-400">
        <Globe size={13} className="text-violet-300" />
        <span>{label}</span>
        <span className="ml-auto text-[10px] text-gray-500">Current: {getLanguageLabel(value)}</span>
      </div>
      <LanguageSelector value={value} onChange={onChange} compact includeSameAsInput />
      {note && <p className="mt-2 text-[10px] text-gray-500">{note}</p>}
    </div>
  );
}
