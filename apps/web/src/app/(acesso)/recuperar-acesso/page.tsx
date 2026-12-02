import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { RecoverForm } from "../_components/recover-form";

export const metadata: Metadata = { title: "Recuperar acesso" };

export default function Page() {
  return (
    <AuthShell>
      <RecoverForm />
    </AuthShell>
  );
}
