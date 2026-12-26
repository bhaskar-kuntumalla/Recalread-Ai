"use client";

import { useEffect, useState } from "react";
import DashboardApp from "@/components/dashboard-app";
import LandingView from "@/components/landing/LandingView";
import { isReturningVisitorLocalFallback, setVisitorCookie } from "@/lib/guest-auth";

export default function HomeGate({ initialSeen }: { initialSeen: boolean }) {
  const [enteredChat, setEnteredChat] = useState(initialSeen);

  useEffect(() => {
    if (initialSeen) return;
    // If cookies were cleared but localStorage still marks a returning visitor
    // (or existing local conversations exist), promote straight to Chat-First and restore cookie.
    if (isReturningVisitorLocalFallback()) {
      setVisitorCookie();
      queueMicrotask(() => setEnteredChat(true));
    }
  }, [initialSeen]);

  if (enteredChat) {
    return <DashboardApp />;
  }

  return <LandingView onStartReading={() => setEnteredChat(true)} />;
}
