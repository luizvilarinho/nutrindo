import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { LoginForm } from "../_components/login-form";

export const metadata: Metadata = { title: "Entrar" };

export default function Page() {
  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  );
}
