import type { Metadata } from "next";
import { PlanView } from "../_components/plan-view";

export const metadata: Metadata = { title: "Plano completo" };

export default function Page() {
  return <PlanView />;
}
