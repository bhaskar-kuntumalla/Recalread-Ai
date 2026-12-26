import { Suspense } from "react";
import { cookies } from "next/headers";
import HomeGate from "@/components/landing/HomeGate";
import { VISITOR_COOKIE_NAME } from "@/lib/guest-auth";

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b0d12]" />}>
      <HomeGateLoader />
    </Suspense>
  );
}

async function HomeGateLoader() {
  const cookieStore = await cookies();
  const seen = cookieStore.get(VISITOR_COOKIE_NAME)?.value === "1";
  return <HomeGate initialSeen={seen} />;
}
