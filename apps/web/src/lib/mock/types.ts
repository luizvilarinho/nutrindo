// Tipos da camada mock. Os tipos de domínio moram em @nutrindo/core; aqui ficam só o banco
// de mentira, a sessão da demonstração e o `hasPassword` do paciente (só existe no mock).
import type { CheckIn, Food, Nutritionist, Patient as DomainPatient, Plan, Settings, Template } from "@nutrindo/core";

export type {
  Anamnesis,
  Assessment,
  CheckIn,
  CheckInStatus,
  Consent,
  ConsentKind,
  EnergyFormulaMethod,
  Food,
  FoodSnapshot,
  FoodSource,
  GoalFormula,
  GoalValues,
  HouseholdMeasure,
  Invite,
  InviteStatus,
  Meal,
  MealOption,
  NutrientKey,
  Nutrients,
  Nutritionist,
  PatientGoal,
  Plan,
  PlanGoal,
  PlanItem,
  PlanStatus,
  Settings,
  Sex,
  Substitution,
  Template,
} from "@nutrindo/core";

export type Patient = DomainPatient & { hasPassword: boolean };

export type Session = { role: "nutricionista" } | { role: "paciente"; patientId: string } | null;

export type MockDb = {
  version: 1;
  session: Session;
  nutritionist: Nutritionist;
  settings: Settings;
  patients: Patient[];
  foods: Food[];
  plans: Plan[];
  templates: Template[];
  checkIns: CheckIn[];
  /** Datas ISO das exportações feitas. */
  exports: string[];
};
