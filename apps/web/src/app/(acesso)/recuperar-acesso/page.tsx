import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { RecoverForm } from "../_components/recover-form";

export const metadata: Metadata = { title: "Recuperar acesso", alternates: { canonical: "/recuperar-acesso" } };

export default function Page() {
  return (
    <AuthShell>
      <RecoverForm />
    </AuthShell>
  );
}
