import { Suspense } from "react";
import { redirect } from "next/navigation";
import DashboardApp from "@/components/dashboard-app";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-white text-sm text-zinc-500 dark:bg-[var(--background)] dark:text-zinc-400">
          Loading workspace…
        </div>
      }
    >
      <AuthenticatedDashboard />
    </Suspense>
  );
}

async function AuthenticatedDashboard() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    redirect("/login?next=/dashboard");
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.id) {
    redirect("/login?next=/dashboard");
  }
  return <DashboardApp />;
}
