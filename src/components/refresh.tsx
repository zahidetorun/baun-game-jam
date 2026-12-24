"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Sayfanın sunucu verisini belirli aralıkla yeniler. */
export function Refresh({ ms }: { ms: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => router.refresh(), ms);
    return () => clearTimeout(t);
  });
  return null;
}
