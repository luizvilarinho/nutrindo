import type { Metadata } from "next";
import { DemoEntry } from "./_components/demo-entry";

export const metadata: Metadata = { title: "Demonstração" };

export default function Home() {
  return <DemoEntry />;
}
