import type { Metadata } from "next";
import { TodayView } from "../_components/today-view";

export const metadata: Metadata = { title: "Hoje" };

export default function Page() {
  return <TodayView />;
}
