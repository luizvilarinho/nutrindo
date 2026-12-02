import type { Metadata } from "next";
import { ProfileView } from "../_components/profile-view";

export const metadata: Metadata = { title: "Perfil" };

export default function Page() {
  return <ProfileView />;
}
