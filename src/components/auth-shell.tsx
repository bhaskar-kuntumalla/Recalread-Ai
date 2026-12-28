import Link from "next/link";
import Logo from "@/components/brand/Logo";

export default function AuthShell({
  children,
  title,
  subtitle,
}: {
  children: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="min-h-dvh bg-[#F9FAFB] text-[#0F172A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-6 sm:px-8">
        <Link href="/" className="flex w-fit items-center" aria-label="RecallRead AI home">
          <Logo variant="full" size="md" />
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[440px]">
            <div className="mb-7 text-center">
              <h1 className="text-balance text-3xl font-bold tracking-[-0.02em] text-[#0F172A] dark:text-[#FAFAFA]">
                {title}
              </h1>
              <p className="mt-2.5 text-sm leading-6 text-[#64748B] dark:text-[#A1A1AA]">
                {subtitle}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-white/[0.08] dark:bg-[#111114] sm:p-8">
              {children}
            </div>
            <p className="mt-6 text-center text-xs text-zinc-500">
              Read · Learn · Remember — RecallRead AI
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
