import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { NewPasswordForm } from "../../_components/new-password-form";

export const metadata: Metadata = { title: "Nova senha" };

export default function Page() {
  return (
    <AuthShell>
      <NewPasswordForm />
    </AuthShell>
  );
}
