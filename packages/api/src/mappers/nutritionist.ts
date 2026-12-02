import type { Nutritionist } from "@nutrindo/core";
import type { NutritionistRow, Profile } from "@nutrindo/db";

/** Nutricionista do domínio: nome do perfil, e-mail da conta, CRN e telefone de contato. */
export function toDomainNutritionist(
  profile: Pick<Profile, "fullName">,
  row: Pick<NutritionistRow, "crnRegion" | "crnNumber" | "contactPhone">,
  email: string,
): Nutritionist {
  return {
    name: profile.fullName,
    email,
    phone: row.contactPhone ?? "",
    crnRegion: row.crnRegion ?? 0,
    crnNumber: row.crnNumber ?? "",
  };
}
