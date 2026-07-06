import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil, Trash2, User, Building2 } from "lucide-react";
import { DEAL_STAGES, formatMoney, type DealStage } from "@/lib/crm-constants";
import { ActivitySheet } from "@/components/activity-sheet";
import { toast } from "sonner";

type Deal = {
  id: string;
  title: string;
  amount: number;
  currency: string;
  stage: DealStage;
  probability: number;
  expected_close_date: string | null;
  company_id: string | null;
  contact_id: string | null;
  notes: string | null;
};

type Ref = { id: string; name?: string; first_name?: string; last_name?: string | null };

export function CrmDeals() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Deal | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const { data: deals = [] } = useQuery({
    queryKey: ["deals"],
    queryFn: async () => {
      const { data, error } = await supabase.from("deals").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data as Deal[];
    },
  });

  const { data: companies = [] } = useQuery({
    queryKey: ["companies-lite"],
    queryFn: async () => {
      const { data } = await supabase.from("companies").select("id, name").order("name");
      return (data ?? []) as Ref[];
    },
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts-lite"],
    queryFn: async () => {
      const { data } = await supabase.from("contacts").select("id, first_name, last_name").order("first_name");
      return (data ?? []) as Ref[];
    },
  });

  const upsertMut = useMutation({
    mutationFn: async (payload: Partial<Deal>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      if (editing) {
        const { error } = await supabase.from("deals").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("deals").insert({ ...payload, owner_id: uid } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setOpen(false); setEditing(null);
      toast.success(editing ? "Сделка обновлена" : "Сделка создана");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const moveMut = useMutation({
    mutationFn: async ({ id, stage }: { id: string; stage: DealStage }) => {
      const { error } = await supabase.from("deals").update({ stage }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("deals").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success("Удалено");
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get("title") ?? "").trim();
    if (!title) return toast.error("Укажите название");
    upsertMut.mutate({
      title,
      amount: Number(fd.get("amount") ?? 0),
      currency: "RUB",
      stage: fd.get("stage") as DealStage,
      probability: Number(fd.get("probability") ?? 10),
      expected_close_date: (String(fd.get("expected_close_date") ?? "") || null) as string | null,
      company_id: (String(fd.get("company_id") ?? "") || null) as string | null,
      contact_id: (String(fd.get("contact_id") ?? "") || null) as string | null,
      notes: String(fd.get("notes") ?? "") || null,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Сделки</h1>
          <p className="text-sm text-muted-foreground">Воронка продаж — перетаскивайте карточки между стадиями</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-2 h-4 w-4" /> Новая сделка</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>{editing ? "Редактировать сделку" : "Новая сделка"}</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div><Label>Название</Label><Input name="title" defaultValue={editing?.title ?? ""} required maxLength={200} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Сумма, ₽</Label><Input name="amount" type="number" step="0.01" min="0" defaultValue={editing?.amount ?? 0} /></div>
                <div><Label>Вероятность, %</Label><Input name="probability" type="number" min="0" max="100" defaultValue={editing?.probability ?? 10} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Стадия</Label>
                  <Select name="stage" defaultValue={editing?.stage ?? "new"}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{DEAL_STAGES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>Ожидаемое закрытие</Label><Input name="expected_close_date" type="date" defaultValue={editing?.expected_close_date ?? ""} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Компания</Label>
                  <Select name="company_id" defaultValue={editing?.company_id ?? "none"}>
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Контакт</Label>
                  <Select name="contact_id" defaultValue={editing?.contact_id ?? "none"}>
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {contacts.map((c) => <SelectItem key={c.id} value={c.id}>{[c.first_name, c.last_name].filter(Boolean).join(" ")}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div><Label>Заметки</Label><Textarea name="notes" defaultValue={editing?.notes ?? ""} rows={3} /></div>
              <DialogFooter><Button type="submit" disabled={upsertMut.isPending}>Сохранить</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-3">
        {DEAL_STAGES.map((stage) => {
          const items = deals.filter((d) => d.stage === stage.value);
          const sum = items.reduce((s, d) => s + Number(d.amount), 0);
          return (
            <div
              key={stage.value}
              className={`flex w-72 shrink-0 flex-col rounded-lg border-t-4 bg-muted/40 ${stage.border}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedId) {
                  const cur = deals.find((d) => d.id === draggedId);
                  if (cur && cur.stage !== stage.value) moveMut.mutate({ id: draggedId, stage: stage.value });
                  setDraggedId(null);
                }
              }}
            >
              <div className="flex items-center justify-between px-3 pt-3">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${stage.dot}`} />
                  <span className="text-sm font-medium">{stage.label}</span>
                  <span className="text-xs text-muted-foreground">({items.length})</span>
                </div>
                <span className="text-xs font-medium text-muted-foreground">{formatMoney(sum)}</span>
              </div>
              <div className="flex flex-col gap-2 p-3">
                {items.length === 0 && <div className="rounded border border-dashed p-6 text-center text-xs text-muted-foreground">Пусто</div>}
                {items.map((d) => {
                  const co = companies.find((c) => c.id === d.company_id);
                  const ct = contacts.find((c) => c.id === d.contact_id);
                  return (
                    <div
                      key={d.id}
                      draggable
                      onDragStart={() => setDraggedId(d.id)}
                      className="group cursor-grab rounded-md border bg-card p-3 shadow-sm transition hover:shadow-md active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-medium leading-tight">{d.title}</div>
                        <div className="flex opacity-0 transition group-hover:opacity-100">
                          <ActivitySheet entityType="deals" entityId={d.id} entityTitle={d.title} size="sm" />
                          <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditing(d); setOpen(true); }}><Pencil className="h-3 w-3" /></Button>
                          <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { if (confirm("Удалить сделку?")) deleteMut.mutate(d.id); }}><Trash2 className="h-3 w-3" /></Button>
                        </div>
                      </div>
                      <div className="mt-2 text-lg font-semibold">{formatMoney(d.amount)}</div>
                      {(co || ct) && (
                        <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                          {co && <div className="flex items-center gap-1"><Building2 className="h-3 w-3" />{co.name}</div>}
                          {ct && <div className="flex items-center gap-1"><User className="h-3 w-3" />{[ct.first_name, ct.last_name].filter(Boolean).join(" ")}</div>}
                        </div>
                      )}
                      {d.expected_close_date && <div className="mt-1 text-xs text-muted-foreground">до {new Date(d.expected_close_date).toLocaleDateString("ru-RU")}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
