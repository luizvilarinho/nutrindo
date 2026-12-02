"use client";

import { useRouter } from "next/navigation";
import { PatientForm } from "@/components/domain/patient-form";
import { PlanLimitNotice, PlanLimitReached, usePatientLimitReached } from "@/components/domain/plan-limit-notice";
import { PageContainer } from "@/components/page-container";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { useCreatePatient } from "@/lib/api/patients";
import type { PatientInput } from "@nutrindo/core";

/**
 * Cadastro de paciente. Com convite, a página do paciente abre o diálogo com o link e o WhatsApp
 * (`?convite=1`); se o e-mail do convite não saiu, `?convite=sem-email` mostra o aviso no diálogo.
 */
export function NewPatient() {
  const router = useRouter();
  const create = useCreatePatient();
  const limitReached = usePatientLimitReached();

  function handleSubmit(values: PatientInput) {
    const { inviteMode, ...data } = values;
    create.mutate(
      { data, invite: inviteMode },
      {
        onSuccess: ({ id, invite }) => {
          if (!invite) router.push(`/pacientes/${id}`);
          else router.push(`/pacientes/${id}?convite=${inviteMode === "email" && !invite.emailSent ? "sem-email" : "1"}`);
        },
      },
    );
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
          <PatientForm
            showInviteOptions
            submitLabel="Salvar paciente"
            pending={create.isPending || create.isSuccess}
            error={create.error}
            onSubmit={handleSubmit}
            onCancel={() => router.push("/pacientes")}
          />
        )}
      </Card>
    </PageContainer>
  );
}
