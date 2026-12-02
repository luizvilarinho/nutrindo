import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { AuthSkeleton } from "../../_components/auth-skeleton";
import { MagicLinkStatus } from "../../_components/magic-link-status";

export const metadata: Metadata = { title: "Link de acesso" };

export default function Page({ params }: PageProps<"/link/[token]">) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthSkeleton />}>{params.then(({ token }) => <MagicLinkStatus token={token} />)}</Suspense>
    </AuthShell>
  );
}
