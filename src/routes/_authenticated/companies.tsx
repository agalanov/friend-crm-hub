import { createFileRoute } from "@tanstack/react-router";
import { CrmCompanies } from "@/components/crm-companies";

export const Route = createFileRoute("/_authenticated/companies")({
  head: () => ({ meta: [{ title: "Компании — CRM" }] }),
  component: CrmCompanies,
});
