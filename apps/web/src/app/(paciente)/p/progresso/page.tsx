import type { Metadata } from "next";
import { ProgressView } from "../_components/progress-view";

export const metadata: Metadata = { title: "Seu progresso" };

export default function Page() {
  return <ProgressView />;
}
