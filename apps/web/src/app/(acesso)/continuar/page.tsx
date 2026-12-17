import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { AuthSkeleton } from "../_components/auth-skeleton";
import { ContinueFlow } from "../_components/continue-flow";

export const metadata: Metadata = { title: "Entrando", robots: { index: false } };

export default function Page() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthSkeleton />}>
        <ContinueFlow />
      </Suspense>
    </AuthShell>
  );
}
