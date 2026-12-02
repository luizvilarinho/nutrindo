import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { PatientLogin } from "../../_components/patient-login";

export const metadata: Metadata = { title: "Entrar no Nutrindo" };

export default function Page() {
  return (
    <AuthShell>
      <PatientLogin />
    </AuthShell>
  );
}
