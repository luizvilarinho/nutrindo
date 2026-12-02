import type { Metadata } from "next";
import { TemplatesLibrary } from "./_components/templates-library";

export const metadata: Metadata = { title: "Modelos" };

export default function Page() {
  return <TemplatesLibrary />;
}
