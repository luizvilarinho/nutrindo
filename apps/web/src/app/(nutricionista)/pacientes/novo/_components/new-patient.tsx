"use client";

import { useRouter } from "next/navigation";
import { PatientForm } from "@/components/domain/patient-form";
import { PlanLimitNotice, PlanLimitReached, usePatientLimitReached } from "@/components/domain/plan-limit-notice";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { createPatient } from "@/lib/mock/actions";
import type { PatientInput } from "@/lib/validation";

/** Cadastro de paciente. Com convite, a página do paciente abre o diálogo de convite. */
export function NewPatient() {
  const router = useRouter();
  const limitReached = usePatientLimitReached();

  function handleSubmit(values: PatientInput) {
    const { inviteMode, ...data } = values;
    const id = createPatient(data, inviteMode);
    router.push(inviteMode === "nenhum" ? `/pacientes/${id}` : `/pacientes/${id}?convite=1`);
  }

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: "Pacientes", href: "/pacientes" }, { label: "Novo paciente" }]}
        title="Novo paciente"
        subtitle="Só o nome é obrigatório. O resto você completa depois, se preferir."
      />
      {!limitReached && <PlanLimitNotice className="w-full max-w-[720px]" />}
      <Card className="w-full max-w-[720px]">
        {limitReached ? (
          <PlanLimitReached />
        ) : (
          <PatientForm showInviteOptions submitLabel="Salvar paciente" onSubmit={handleSubmit} onCancel={() => router.push("/pacientes")} />
        )}
      </Card>
    </PageContainer>
  );
}
