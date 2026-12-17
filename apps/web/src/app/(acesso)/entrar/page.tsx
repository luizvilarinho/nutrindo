import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { AuthSkeleton } from "../_components/auth-skeleton";
import { LoginForm } from "../_components/login-form";

export const metadata: Metadata = { title: "Entrar", alternates: { canonical: "/entrar" } };

export default function Page() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthSkeleton />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
