import type { Metadata } from "next";
import { ImportWizard } from "./_components/import-wizard";

export const metadata: Metadata = { title: "Importar pacientes" };

export default function Page() {
  return <ImportWizard />;
}
