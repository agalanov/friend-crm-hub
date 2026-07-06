import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Phone, Users as UsersIcon, Mail, Calendar, ClipboardList } from "lucide-react";
import { TASK_TYPES, TASK_STATUSES, type TaskStatus, type TaskType } from "@/lib/crm-constants";
import { ActivitySheet } from "@/components/activity-sheet";
import { toast } from "sonner";

type Task = {
  id: string;
  title: string;
  description: string | null;
  type: TaskType;
  status: TaskStatus;
  due_at: string | null;
  deal_id: string | null;
  contact_id: string | null;
  lead_id: string | null;
};

const iconFor: Record<TaskType, React.ComponentType<{ className?: string }>> = {
  call: Phone, meeting: UsersIcon, email: Mail, task: ClipboardList,
};

export function CrmTasks() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["tasks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks").select("*").order("due_at", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data as Task[];
    },
  });

  const { data: deals = [] } = useQuery({
    queryKey: ["deals-lite"],
    queryFn: async () => {
      const { data } = await supabase.from("deals").select("id, title").order("created_at", { ascending: false });
      return (data ?? []) as { id: string; title: string }[];
    },
  });

  const createMut = useMutation({
    mutationFn: async (payload: Partial<Task>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      const { error } = await supabase.from("tasks").insert({ ...payload, owner_id: uid } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setOpen(false);
      toast.success("Задача создана");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TaskStatus }) => {
      const { error } = await supabase.from("tasks").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get("title") ?? "").trim();
    if (!title) return toast.error("Укажите название");
    const due = String(fd.get("due_at") ?? "");
    createMut.mutate({
      title,
      description: String(fd.get("description") ?? "") || null,
      type: fd.get("type") as TaskType,
      status: "open",
      due_at: due ? new Date(due).toISOString() : null,
      deal_id: (String(fd.get("deal_id") ?? "") || null) as string | null,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Задачи и активности</h1>
          <p className="text-sm text-muted-foreground">Звонки, встречи, дедлайны по сделкам</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" /> Новая задача</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Новая задача</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div><Label>Название</Label><Input name="title" required /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Тип</Label>
                  <Select name="type" defaultValue="task">
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{TASK_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>Дедлайн</Label><Input name="due_at" type="datetime-local" /></div>
              </div>
              <div>
                <Label>Связать со сделкой</Label>
                <Select name="deal_id" defaultValue="none">
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {deals.map((d) => <SelectItem key={d.id} value={d.id}>{d.title}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Описание</Label><Textarea name="description" rows={3} /></div>
              <DialogFooter><Button type="submit" disabled={createMut.isPending}>Создать</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="space-y-2">
        {isLoading && <div className="text-center text-muted-foreground">Загрузка…</div>}
        {!isLoading && tasks.length === 0 && (
          <div className="rounded-lg border border-dashed p-12 text-center text-muted-foreground">Задач пока нет</div>
        )}
        {tasks.map((t) => {
          const Icon = iconFor[t.type];
          const isDone = t.status === "done";
          const overdue = t.due_at && !isDone && new Date(t.due_at) < new Date();
          const statusMeta = TASK_STATUSES.find((s) => s.value === t.status);
          const deal = deals.find((d) => d.id === t.deal_id);
          return (
            <div key={t.id} className={`flex items-start gap-3 rounded-lg border bg-card p-4 ${isDone ? "opacity-60" : ""}`}>
              <Checkbox
                checked={isDone}
                onCheckedChange={(v) => toggleMut.mutate({ id: t.id, status: v ? "done" : "open" })}
                className="mt-1"
              />
              <Icon className="mt-1 h-4 w-4 text-muted-foreground" />
              <div className="flex-1 min-w-0">
                <div className={`font-medium ${isDone ? "line-through" : ""}`}>{t.title}</div>
                {t.description && <div className="mt-0.5 text-sm text-muted-foreground">{t.description}</div>}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant={isDone ? "outline" : "secondary"}>{statusMeta?.label}</Badge>
                  {t.due_at && (
                    <span className={`flex items-center gap-1 ${overdue ? "text-destructive" : "text-muted-foreground"}`}>
                      <Calendar className="h-3 w-3" />
                      {new Date(t.due_at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}
                      {overdue && " — просрочено"}
                    </span>
                  )}
                  {deal && <span className="text-muted-foreground">→ {deal.title}</span>}
                </div>
              </div>
              <ActivitySheet entityType="tasks" entityId={t.id} entityTitle={t.title} />
              <Button size="icon" variant="ghost" onClick={() => { if (confirm("Удалить задачу?")) deleteMut.mutate(t.id); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
