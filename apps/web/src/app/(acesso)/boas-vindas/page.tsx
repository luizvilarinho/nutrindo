import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { AuthSkeleton } from "../_components/auth-skeleton";
import { WelcomeForm } from "../_components/welcome-form";

export const metadata: Metadata = { title: "Boas-vindas", robots: { index: false } };

export default function Page() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthSkeleton />}>
        <WelcomeForm />
      </Suspense>
    </AuthShell>
  );
}
