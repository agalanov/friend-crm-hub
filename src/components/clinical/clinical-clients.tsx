import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, User, Phone, Mail, Search } from "lucide-react";
import { toast } from "sonner";
import { GenerateDocumentDialog } from "@/components/clinical/generate-document-dialog";

type Client = {
  id: string; first_name: string; last_name: string | null;
  phone: string | null; email: string | null; birth_date: string | null;
  gender: string | null; notes: string | null;
};

const db = supabase as unknown as {
  from: (t: string) => ReturnType<typeof supabase.from>;
};

export function ClinicalClients() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Client | null>(null);

  const { data: clients = [], isLoading } = useQuery({
    queryKey: ["clients"],
    queryFn: async () => {
      const { data, error } = await db.from("clients").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Client[];
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      `${c.first_name} ${c.last_name ?? ""} ${c.phone ?? ""} ${c.email ?? ""}`.toLowerCase().includes(q)
    );
  }, [clients, search]);

  const upsertMut = useMutation({
    mutationFn: async (payload: Partial<Client>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      if (editing) {
        const { error } = await db.from("clients").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await db.from("clients").insert({ ...payload, owner_id: uid } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clients"] });
      setOpen(false); setEditing(null);
      toast.success(editing ? "Обновлено" : "Создано");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("clients").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["clients"] }); toast.success("Удалено"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const first = String(fd.get("first_name") ?? "").trim();
    if (!first) return toast.error("Укажите имя");
    upsertMut.mutate({
      first_name: first,
      last_name: String(fd.get("last_name") ?? "") || null,
      phone: String(fd.get("phone") ?? "") || null,
      email: String(fd.get("email") ?? "") || null,
      birth_date: String(fd.get("birth_date") ?? "") || null,
      gender: String(fd.get("gender") ?? "") || null,
      notes: String(fd.get("notes") ?? "") || null,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Клиенты</h1>
          <p className="text-sm text-muted-foreground">Медицинская картотека, история визитов и платежей</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" /> Новый клиент</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>{editing ? "Редактировать клиента" : "Новый клиент"}</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Имя</Label><Input name="first_name" defaultValue={editing?.first_name ?? ""} required /></div>
                <div><Label>Фамилия</Label><Input name="last_name" defaultValue={editing?.last_name ?? ""} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Телефон</Label><Input name="phone" defaultValue={editing?.phone ?? ""} /></div>
                <div><Label>Email</Label><Input name="email" type="email" defaultValue={editing?.email ?? ""} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Дата рождения</Label><Input name="birth_date" type="date" defaultValue={editing?.birth_date ?? ""} /></div>
                <div><Label>Пол</Label><Input name="gender" defaultValue={editing?.gender ?? ""} placeholder="М / Ж" /></div>
              </div>
              <div><Label>Заметки</Label><Textarea name="notes" defaultValue={editing?.notes ?? ""} rows={3} /></div>
              <DialogFooter><Button type="submit" disabled={upsertMut.isPending}>Сохранить</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input className="pl-8" placeholder="Поиск по имени, телефону, email…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow>
            <TableHead>ФИО</TableHead><TableHead>Телефон</TableHead><TableHead>Email</TableHead>
            <TableHead>Дата рождения</TableHead><TableHead className="w-32" />
          </TableRow></TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Загрузка…</TableCell></TableRow>}
            {!isLoading && filtered.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Клиентов пока нет</TableCell></TableRow>}
            {filtered.map((c) => (
              <TableRow key={c.id} className="cursor-pointer" onClick={() => setSelected(c)}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-2"><User className="h-4 w-4 text-muted-foreground" />{c.first_name} {c.last_name ?? ""}</div>
                </TableCell>
                <TableCell>{c.phone ? <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{c.phone}</span> : "—"}</TableCell>
                <TableCell>{c.email ? <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" />{c.email}</span> : "—"}</TableCell>
                <TableCell className="text-muted-foreground">{c.birth_date ?? "—"}</TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  <Button size="icon" variant="ghost" onClick={() => { setEditing(c); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => { if (confirm("Удалить клиента?")) deleteMut.mutate(c.id); }}><Trash2 className="h-4 w-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
          {selected && <ClientCard client={selected} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ClientCard({ client }: { client: Client }) {
  const qc = useQueryClient();
  const { data: visits = [] } = useQuery({
    queryKey: ["client-visits", client.id],
    queryFn: async () => {
      const { data } = await db.from("visits").select("*").eq("client_id", client.id).order("starts_at", { ascending: false });
      return (data ?? []) as Array<{ id: string; service_name: string | null; starts_at: string; status: string; price: number }>;
    },
  });
  const { data: payments = [] } = useQuery({
    queryKey: ["client-payments", client.id],
    queryFn: async () => {
      const { data } = await db.from("client_payments").select("*").eq("client_id", client.id).order("paid_at", { ascending: false });
      return (data ?? []) as Array<{ id: string; amount: number; currency: string; method: string | null; paid_at: string }>;
    },
  });
  const { data: docs = [] } = useQuery({
    queryKey: ["client-docs", client.id],
    queryFn: async () => {
      const { data } = await db.from("client_documents").select("*").eq("client_id", client.id).order("created_at", { ascending: false });
      return (data ?? []) as Array<{ id: string; title: string; doc_type: string | null; url: string | null; created_at: string }>;
    },
  });
  const { data: comms = [] } = useQuery({
    queryKey: ["client-comms", client.id],
    queryFn: async () => {
      const { data } = await db.from("client_communications").select("*").eq("client_id", client.id).order("occurred_at", { ascending: false });
      return (data ?? []) as Array<{ id: string; channel: string; direction: string; subject: string | null; body: string | null; occurred_at: string }>;
    },
  });

  const addComm = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const { data: userRes } = await supabase.auth.getUser();
    const { error } = await db.from("client_communications").insert({
      client_id: client.id,
      channel: String(fd.get("channel") ?? "note"),
      direction: "out",
      subject: String(fd.get("subject") ?? "") || null,
      body: String(fd.get("body") ?? "") || null,
      owner_id: userRes.user!.id,
    } as never);
    if (error) return toast.error(error.message);
    (e.target as HTMLFormElement).reset();
    qc.invalidateQueries({ queryKey: ["client-comms", client.id] });
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle>{client.first_name} {client.last_name ?? ""}</SheetTitle>
      </SheetHeader>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-muted-foreground">
        <div><Phone className="mr-1 inline h-3 w-3" />{client.phone ?? "—"}</div>
        <div><Mail className="mr-1 inline h-3 w-3" />{client.email ?? "—"}</div>
      </div>

      <Tabs defaultValue="visits" className="mt-4">
        <TabsList className="w-full">
          <TabsTrigger value="visits" className="flex-1">Визиты ({visits.length})</TabsTrigger>
          <TabsTrigger value="payments" className="flex-1">Платежи ({payments.length})</TabsTrigger>
          <TabsTrigger value="docs" className="flex-1">Документы ({docs.length})</TabsTrigger>
          <TabsTrigger value="comms" className="flex-1">Общение ({comms.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="visits" className="space-y-2">
          {visits.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Визитов нет</p>}
          {visits.map((v) => (
            <div key={v.id} className="rounded-md border p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">{v.service_name ?? "Приём"}</span>
                <span className="text-xs text-muted-foreground">{new Date(v.starts_at).toLocaleString()}</span>
              </div>
              <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>{v.status}</span>
                <span>{Number(v.price).toLocaleString()} ₽</span>
              </div>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="payments" className="space-y-2">
          {payments.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Платежей нет</p>}
          {payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
              <div>
                <div className="font-medium">{Number(p.amount).toLocaleString()} {p.currency}</div>
                <div className="text-xs text-muted-foreground">{p.method ?? "—"} · {new Date(p.paid_at).toLocaleString()}</div>
              </div>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="docs" className="space-y-2">
          <div className="flex justify-end">
            <GenerateDocumentDialog client={client} />
          </div>
          {docs.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Документов нет</p>}
          {docs.map((d) => (
            <div key={d.id} className="rounded-md border p-3 text-sm">
              <div className="font-medium">{d.title}</div>
              <div className="text-xs text-muted-foreground">{d.doc_type ?? "—"} · {new Date(d.created_at).toLocaleDateString()}</div>
              {d.url && <a href={d.url} target="_blank" rel="noreferrer" className="text-primary text-xs hover:underline">Открыть</a>}
            </div>
          ))}
        </TabsContent>

        <TabsContent value="comms" className="space-y-3">
          <form onSubmit={addComm} className="space-y-2 rounded-md border p-3">
            <div className="grid grid-cols-2 gap-2">
              <Input name="channel" placeholder="Канал (email/phone/note)" defaultValue="note" />
              <Input name="subject" placeholder="Тема" />
            </div>
            <Textarea name="body" placeholder="Содержание…" rows={2} />
            <Button type="submit" size="sm">Добавить запись</Button>
          </form>
          {comms.map((c) => (
            <div key={c.id} className="rounded-md border p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">{c.subject ?? c.channel}</span>
                <span className="text-xs text-muted-foreground">{new Date(c.occurred_at).toLocaleString()}</span>
              </div>
              {c.body && <p className="mt-1 text-muted-foreground">{c.body}</p>}
            </div>
          ))}
        </TabsContent>
      </Tabs>
    </>
  );
}
