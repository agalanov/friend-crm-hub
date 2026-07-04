import { createFileRoute } from "@tanstack/react-router";
import { CrmLeads } from "@/components/crm-leads";

export const Route = createFileRoute("/_authenticated/leads")({
  head: () => ({ meta: [{ title: "Лиды — CRM" }] }),
  component: CrmLeads,
});
