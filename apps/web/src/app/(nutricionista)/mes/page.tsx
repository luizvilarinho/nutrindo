import type { Metadata } from "next";
import { Suspense } from "react";
import { MONTH_NAV } from "@/components/shell/nav-config";
import { PageSkeleton } from "@/components/ui/skeleton";
import { MonthView } from "./_components/month-view";

export const metadata: Metadata = { title: MONTH_NAV.label };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MonthView />
    </Suspense>
  );
}
