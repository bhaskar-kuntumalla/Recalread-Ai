import Link from "next/link";
import { BookOpen } from "lucide-react";

export default function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="min-h-screen bg-[#0b0d12] text-white">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute left-1/2 top-[-120px] h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-violet-600/15 blur-[120px]" />
      </div>
      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-6 sm:px-8">
        <Link href="/" className="flex w-fit items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 shadow-lg shadow-violet-600/20"><BookOpen size={22} /></div>
          <div className="leading-none">
            <p className="text-[17px] font-semibold tracking-tight">RecallRead <span className="text-violet-400">AI</span></p>
            <p className="mt-1 text-[9px] tracking-[2px] text-gray-500">READ · LEARN · REMEMBER</p>
          </div>
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[460px]">
            <div className="mb-8 text-center">
              <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
              <p className="mt-3 text-sm leading-7 text-gray-400">{subtitle}</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#121620]/90 p-6 shadow-2xl shadow-black/20 backdrop-blur sm:p-8">
              {children}
            </div>
            <p className="mt-6 text-center text-[11px] text-gray-600">By continuing, you agree to our <span className="text-gray-400">Terms</span> and <span className="text-gray-400">Privacy Policy</span>.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
