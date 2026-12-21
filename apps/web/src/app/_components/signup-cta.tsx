"use client";

import type { CtaPosition } from "@nutrindo/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { trackConversion } from "@/lib/analytics/conversion";
import { storedOriginLabel } from "@/lib/analytics/origin";

/** Botão da landing que leva ao cadastro e registra o clique (`cta_clicado`) com a posição na página. */
export function SignupCta({ position, className, children }: { position: CtaPosition; className: string; children: ReactNode }) {
  return (
    <Link
      href="/cadastro"
      className={className}
      onClick={() => trackConversion({ name: "cta_clicado", props: { posicao: position, origem: storedOriginLabel() } })}
    >
      {children}
    </Link>
  );
}
