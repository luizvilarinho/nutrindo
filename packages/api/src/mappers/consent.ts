import type { Consent } from "@nutrindo/core";
import type { ConsentRow } from "@nutrindo/db";

export function toDomainConsent(row: Pick<ConsentRow, "kind" | "termsVersion" | "acceptedAt">): Consent {
  return { kind: row.kind, version: row.termsVersion, acceptedAt: row.acceptedAt.toISOString() };
}
