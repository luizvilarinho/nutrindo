import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { SignUpForm } from "../_components/signup-form";

export const metadata: Metadata = { title: "Criar conta" };

export default function Page() {
  return (
    <AuthShell>
      <SignUpForm />
    </AuthShell>
  );
}
