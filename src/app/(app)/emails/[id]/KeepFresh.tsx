"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Keeps the numbers up to date while an email is going out.
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 5000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
