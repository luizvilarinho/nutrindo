import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { NewPasswordForm } from "../../_components/new-password-form";

export const metadata: Metadata = { title: "Nova senha", robots: { index: false } };

export default function Page() {
  return (
    <AuthShell>
      <NewPasswordForm />
    </AuthShell>
  );
}
