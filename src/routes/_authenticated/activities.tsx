import { createFileRoute } from "@tanstack/react-router";
import { CrmActivities } from "@/components/crm-activities";

export const Route = createFileRoute("/_authenticated/activities")({
  head: () => ({ meta: [{ title: "История активностей — CRM" }] }),
  component: () => <CrmActivities />,
});
