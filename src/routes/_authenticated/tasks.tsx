import { createFileRoute } from "@tanstack/react-router";
import { CrmTasks } from "@/components/crm-tasks";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({ meta: [{ title: "Задачи — CRM" }] }),
  component: CrmTasks,
});
