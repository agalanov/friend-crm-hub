import { createFileRoute } from "@tanstack/react-router";
import { CrmReports } from "@/components/crm-reports";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({ meta: [{ title: "Отчёты — CRM" }] }),
  component: CrmReports,
});
