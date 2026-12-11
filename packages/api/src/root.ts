import { clinicalRouter } from "./routers/clinical";
import { exportsRouter } from "./routers/exports";
import { followUpRouter } from "./routers/follow-up";
import { foodsRouter } from "./routers/foods";
import { healthRouter } from "./routers/health";
import { invitesRouter } from "./routers/invites";
import { patientAreaRouter } from "./routers/patient-area";
import { patientsRouter } from "./routers/patients";
import { plansRouter } from "./routers/plans";
import { settingsRouter } from "./routers/settings";
import { subscriptionRouter } from "./routers/subscription";
import { templatesRouter } from "./routers/templates";
import { viewerRouter } from "./routers/viewer";
import { createCallerFactory, createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: healthRouter,
  foods: foodsRouter,
  viewer: viewerRouter,
  patients: patientsRouter,
  invites: invitesRouter,
  clinical: clinicalRouter,
  followUp: followUpRouter,
  templates: templatesRouter,
  plans: plansRouter,
  patientArea: patientAreaRouter,
  settings: settingsRouter,
  exports: exportsRouter,
  subscription: subscriptionRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
