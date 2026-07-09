import { createFileRoute } from "@tanstack/react-router";
import { ClinicalSchedule } from "@/components/clinical/clinical-schedule";

export const Route = createFileRoute("/_authenticated/schedule")({
  head: () => ({ meta: [{ title: "Расписание — CRM" }] }),
  component: ClinicalSchedule,
});
