export type DealStage = "new" | "qualification" | "proposal" | "negotiation" | "contract" | "won" | "lost";
export type LeadStatus = "new" | "qualification" | "rejected" | "converted";
export type TaskStatus = "open" | "done" | "cancelled";
export type TaskType = "call" | "meeting" | "email" | "task";

export interface StageMeta {
  value: DealStage;
  label: string;
  dot: string;
  bar: string;
  border: string;
}

export const DEAL_STAGES: StageMeta[] = [
  { value: "new", label: "Новая", dot: "bg-slate-400", bar: "bg-slate-400", border: "border-slate-300" },
  { value: "qualification", label: "Квалификация", dot: "bg-blue-500", bar: "bg-blue-500", border: "border-blue-300" },
  { value: "proposal", label: "КП / Презентация", dot: "bg-indigo-500", bar: "bg-indigo-500", border: "border-indigo-300" },
  { value: "negotiation", label: "Переговоры", dot: "bg-violet-500", bar: "bg-violet-500", border: "border-violet-300" },
  { value: "contract", label: "Договор", dot: "bg-amber-500", bar: "bg-amber-500", border: "border-amber-300" },
  { value: "won", label: "Успех", dot: "bg-emerald-500", bar: "bg-emerald-500", border: "border-emerald-300" },
  { value: "lost", label: "Провал", dot: "bg-rose-500", bar: "bg-rose-500", border: "border-rose-300" },
];

export const LEAD_STATUSES: { value: LeadStatus; label: string; variant: "default" | "secondary" | "destructive" | "outline" }[] = [
  { value: "new", label: "Новый", variant: "default" },
  { value: "qualification", label: "Квалификация", variant: "secondary" },
  { value: "converted", label: "Конвертирован", variant: "outline" },
  { value: "rejected", label: "Отклонён", variant: "destructive" },
];

export const TASK_TYPES: { value: TaskType; label: string }[] = [
  { value: "call", label: "Звонок" },
  { value: "meeting", label: "Встреча" },
  { value: "email", label: "Email" },
  { value: "task", label: "Задача" },
];

export const TASK_STATUSES: { value: TaskStatus; label: string }[] = [
  { value: "open", label: "Открыта" },
  { value: "done", label: "Выполнена" },
  { value: "cancelled", label: "Отменена" },
];

export const formatMoney = (n: number | string | null | undefined, currency = "RUB") => {
  const v = Number(n ?? 0);
  return new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);
};
