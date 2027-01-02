import { Apple, CalendarDays, ChartColumn, ClipboardList, House, LayoutTemplate, Settings, Stethoscope, Sun, User, UserRound, Users, type LucideIcon } from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  /** Rótulo curto da navegação inferior. */
  shortLabel?: string;
  icon: LucideIcon;
  /** Prefixos que também marcam o item como ativo. */
  match?: string[];
};

export const NUTRITIONIST_NAV: NavItem[] = [
  { href: "/inicio", label: "Início", icon: House },
  { href: "/pacientes", label: "Pacientes", icon: Users, match: ["/pacientes", "/planos"] },
  { href: "/modelos", label: "Modelos", icon: LayoutTemplate },
  { href: "/alimentos", label: "Alimentos", icon: Apple },
];

/** Tela do mês. Único lugar com o nome dela: menu, título da página e da aba. No celular fica em "Mais". */
export const MONTH_NAV: NavItem = { href: "/mes", label: "Meu mês", icon: ChartColumn };

export const SETTINGS_NAV: NavItem = { href: "/configuracoes", label: "Configurações", icon: Settings };

/** Troca de área: todo nutricionista também tem a área do paciente (e volta por aqui). */
export const PATIENT_AREA_NAV: NavItem = { href: "/p/hoje", label: "Área do paciente", icon: UserRound };
export const NUTRITIONIST_AREA_NAV: NavItem = { href: "/inicio", label: "Área do nutricionista", icon: Stethoscope };

export const PATIENT_NAV: NavItem[] = [
  { href: "/p/hoje", label: "Hoje", icon: Sun },
  { href: "/p/plano", label: "Plano completo", shortLabel: "Plano", icon: ClipboardList },
  { href: "/p/progresso", label: "Progresso", icon: CalendarDays },
  { href: "/p/perfil", label: "Perfil", icon: User },
];

export function isNavActive(pathname: string | null, item: NavItem): boolean {
  if (!pathname) return false;
  const prefixes = item.match ?? [item.href];
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
