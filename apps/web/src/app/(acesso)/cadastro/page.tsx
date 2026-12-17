import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { AuthSkeleton } from "../_components/auth-skeleton";
import { SignUpForm } from "../_components/signup-form";

export const metadata: Metadata = { title: "Criar conta", alternates: { canonical: "/cadastro" } };

export default function Page() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthSkeleton />}>
        <SignUpForm />
      </Suspense>
    </AuthShell>
  );
}
