"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { countPage } from "@/lib/visitCount";

// Mounted once in the root layout: counts each page in our own totals
// (lib/visitCount -> 3pandalabs/admin visits/). Renders nothing.
export function VisitTracker() {
  const pathname = usePathname();
  useEffect(() => {
    countPage(pathname);
  }, [pathname]);
  return null;
}
