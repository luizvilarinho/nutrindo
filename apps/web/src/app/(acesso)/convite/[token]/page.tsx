import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { AuthSkeleton } from "../../_components/auth-skeleton";
import { InAppNotice } from "../../_components/in-app-notice";
import { InviteFlow } from "../../_components/invite-flow";

export const metadata: Metadata = { title: "Convite", robots: { index: false } };

export default function Page({ params }: PageProps<"/convite/[token]">) {
  return (
    <AuthShell width="wide">
      <InAppNotice />
      <Suspense fallback={<AuthSkeleton />}>{params.then(({ token }) => <InviteFlow token={token} />)}</Suspense>
    </AuthShell>
  );
}
