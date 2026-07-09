import { Fragment, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";

const db = supabase as unknown as { from: (t: string) => ReturnType<typeof supabase.from> };

type Executor = { id: string; full_name: string; specialization: string | null; color: string };
type Cabinet = { id: string; name: string; color: string };
type Client = { id: string; first_name: string; last_name: string | null };
type Visit = {
  id: string; client_id: string; executor_id: string | null; cabinet_id: string | null;
  service_name: string | null; starts_at: string; ends_at: string; status: string; price: number;
};

const HOURS = Array.from({ length: 12 }, (_, i) => 8 + i); // 8..19
const STATUS_LABEL: Record<string, string> = {
  scheduled: "Создан", confirmed: "Подтверждён", completed: "Завершён", cancelled: "Отменён", no_show: "Не пришёл",
};
const STATUS_COLOR: Record<string, string> = {
  scheduled: "bg-blue-500", confirmed: "bg-emerald-500", completed: "bg-slate-500",
  cancelled: "bg-rose-500", no_show: "bg-amber-500",
};

function toDayKey(d: Date) { return d.toISOString().slice(0, 10); }

export function ClinicalSchedule() {
  const qc = useQueryClient();
  const [day, setDay] = useState<Date>(new Date());
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Visit | null>(null);

  const dayStart = new Date(day); dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(day); dayEnd.setHours(23, 59, 59, 999);

  const { data: executors = [] } = useQuery({
    queryKey: ["executors"],
    queryFn: async () => {
      const { data } = await db.from("executors").select("*").eq("is_active", true).order("sort_order");
      return (data ?? []) as Executor[];
    },
  });
  const { data: cabinets = [] } = useQuery({
    queryKey: ["cabinets"],
    queryFn: async () => {
      const { data } = await db.from("cabinets").select("*").eq("is_active", true).order("sort_order");
      return (data ?? []) as Cabinet[];
    },
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["clients-lite"],
    queryFn: async () => {
      const { data } = await db.from("clients").select("id, first_name, last_name").order("first_name");
      return (data ?? []) as Client[];
    },
  });
  const { data: visits = [] } = useQuery({
    queryKey: ["visits-day", toDayKey(day)],
    queryFn: async () => {
      const { data, error } = await db.from("visits")
        .select("*").gte("starts_at", dayStart.toISOString()).lte("starts_at", dayEnd.toISOString())
        .order("starts_at");
      if (error) throw error;
      return (data ?? []) as Visit[];
    },
  });

  const byExec = useMemo(() => {
    const m = new Map<string, Visit[]>();
    for (const e of executors) m.set(e.id, []);
    m.set("_none", []);
    for (const v of visits) {
      const k = v.executor_id ?? "_none";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(v);
    }
    return m;
  }, [visits, executors]);

  const upsertMut = useMutation({
    mutationFn: async (payload: Partial<Visit>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      if (editing) {
        const { error } = await db.from("visits").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await db.from("visits").insert({ ...payload, owner_id: uid } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["visits-day"] });
      setOpen(false); setEditing(null);
      toast.success(editing ? "Обновлено" : "Записано");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("visits").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["visits-day"] }); toast.success("Удалено"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const client_id = String(fd.get("client_id") ?? "");
    const start = String(fd.get("starts_at") ?? "");
    const durMin = Number(fd.get("duration") ?? 60);
    if (!client_id || !start) return toast.error("Клиент и время обязательны");
    const startsAt = new Date(start);
    const endsAt = new Date(startsAt.getTime() + durMin * 60_000);
    upsertMut.mutate({
      client_id,
      executor_id: String(fd.get("executor_id") ?? "none") === "none" ? null : String(fd.get("executor_id")),
      cabinet_id: String(fd.get("cabinet_id") ?? "none") === "none" ? null : String(fd.get("cabinet_id")),
      service_name: String(fd.get("service_name") ?? "") || null,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: String(fd.get("status") ?? "scheduled") as Visit["status"],
      price: Number(fd.get("price") ?? 0),
      notes: (String(fd.get("notes") ?? "") || null),
    } as Partial<Visit> & { notes: string | null });
  };

  const columns = executors.length > 0 ? executors : [];
  const shiftDay = (n: number) => { const nd = new Date(day); nd.setDate(nd.getDate() + n); setDay(nd); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Расписание</h1>
          <p className="text-sm text-muted-foreground">Сетка записи по исполнителям и кабинетам</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="icon" variant="outline" onClick={() => shiftDay(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Input type="date" value={toDayKey(day)} onChange={(e) => setDay(new Date(e.target.value))} className="w-40" />
          <Button size="icon" variant="outline" onClick={() => shiftDay(1)}><ChevronRight className="h-4 w-4" /></Button>
          <Button variant="ghost" onClick={() => setDay(new Date())}>Сегодня</Button>
          <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
            <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" /> Запись</Button></DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader><DialogTitle>{editing ? "Изменить визит" : "Новая запись"}</DialogTitle></DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <Label>Клиент</Label>
                  <Select name="client_id" defaultValue={editing?.client_id}>
                    <SelectTrigger><SelectValue placeholder="Выберите клиента" /></SelectTrigger>
                    <SelectContent>
                      {clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.first_name} {c.last_name ?? ""}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Исполнитель</Label>
                    <Select name="executor_id" defaultValue={editing?.executor_id ?? "none"}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">—</SelectItem>
                        {executors.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Кабинет</Label>
                    <Select name="cabinet_id" defaultValue={editing?.cabinet_id ?? "none"}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">—</SelectItem>
                        {cabinets.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div><Label>Услуга</Label><Input name="service_name" defaultValue={editing?.service_name ?? ""} /></div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2"><Label>Начало</Label><Input name="starts_at" type="datetime-local" defaultValue={editing ? editing.starts_at.slice(0, 16) : `${toDayKey(day)}T10:00`} required /></div>
                  <div><Label>Мин.</Label><Input name="duration" type="number" defaultValue={editing ? Math.round((new Date(editing.ends_at).getTime() - new Date(editing.starts_at).getTime()) / 60000) : 60} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Статус</Label>
                    <Select name="status" defaultValue={editing?.status ?? "scheduled"}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>Цена</Label><Input name="price" type="number" step="0.01" defaultValue={editing?.price ?? 0} /></div>
                </div>
                <div><Label>Заметки</Label><Textarea name="notes" rows={2} /></div>
                <DialogFooter className="flex justify-between">
                  {editing && <Button type="button" variant="destructive" onClick={() => { if (confirm("Удалить?")) { deleteMut.mutate(editing.id); setOpen(false); setEditing(null); } }}>Удалить</Button>}
                  <Button type="submit" disabled={upsertMut.isPending}>Сохранить</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <div className="grid" style={{ gridTemplateColumns: `80px repeat(${Math.max(columns.length, 1)}, minmax(180px, 1fr))` }}>
          <div className="border-b border-r bg-muted/40 p-2 text-xs font-medium text-muted-foreground">Время</div>
          {columns.length === 0 && <div className="border-b p-2 text-sm text-muted-foreground">Добавьте исполнителей в справочнике</div>}
          {columns.map((e) => (
            <div key={e.id} className="border-b border-r p-2 text-sm font-medium" style={{ borderTopColor: e.color, borderTopWidth: 3 }}>
              {e.full_name}
              {e.specialization && <div className="text-xs text-muted-foreground">{e.specialization}</div>}
            </div>
          ))}
          {HOURS.map((h) => (
            <Fragment key={`row-${h}`}>
              <div key={`t-${h}`} className="border-b border-r bg-muted/20 p-2 text-xs text-muted-foreground">{String(h).padStart(2, "0")}:00</div>
              {columns.map((e) => {
                const items = (byExec.get(e.id) ?? []).filter((v) => new Date(v.starts_at).getHours() === h);
                return (
                  <div key={`c-${e.id}-${h}`} className="min-h-14 border-b border-r p-1">
                    {items.map((v) => {
                      const client = clients.find((c) => c.id === v.client_id);
                      const cabinet = cabinets.find((c) => c.id === v.cabinet_id);
                      return (
                        <button
                          key={v.id}
                          onClick={() => { setEditing(v); setOpen(true); }}
                          className="mb-1 block w-full rounded border-l-4 bg-background p-1.5 text-left text-xs hover:bg-accent"
                          style={{ borderLeftColor: cabinet?.color ?? e.color }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium">{new Date(v.starts_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                            <span className={`h-2 w-2 rounded-full ${STATUS_COLOR[v.status] ?? "bg-slate-400"}`} />
                          </div>
                          <div className="truncate">{client ? `${client.first_name} ${client.last_name ?? ""}` : "—"}</div>
                          {v.service_name && <div className="truncate text-muted-foreground">{v.service_name}</div>}
                          {cabinet && <Badge variant="secondary" className="mt-1 text-[10px]">{cabinet.name}</Badge>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {Object.entries(STATUS_LABEL).map(([k, v]) => (
          <span key={k} className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${STATUS_COLOR[k]}`} />{v}</span>
        ))}
      </div>
    </div>
  );
}
