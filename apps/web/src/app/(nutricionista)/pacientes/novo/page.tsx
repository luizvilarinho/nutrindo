import type { Metadata } from "next";
import { NewPatient } from "./_components/new-patient";

export const metadata: Metadata = { title: "Novo paciente" };

export default function Page() {
  return <NewPatient />;
}
