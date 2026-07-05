import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, Tag as TagIcon } from "lucide-react";
import { toast } from "sonner";

type Ref = { id: string; name: string; is_active: boolean; sort_order: number };
type Tag = { id: string; name: string; color: string };

function useIsAdmin() {
  const { data } = useQuery({
    queryKey: ["is-admin"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return false;
      const { data: r } = await supabase.from("user_roles").select("role").eq("user_id", u.user.id);
      return (r ?? []).some((x) => x.role === "admin");
    },
  });
  return !!data;
}

function RefTable({ table, title }: { table: "lead_sources" | "industries"; title: string }) {
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Ref | null>(null);

  const { data = [], isLoading } = useQuery({
    queryKey: [table],
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select("*").order("sort_order").order("name");
      if (error) throw error;
      return data as Ref[];
    },
  });

  const upsert = useMutation({
    mutationFn: async (p: Partial<Ref>) => {
      if (editing) {
        const { error } = await supabase.from(table).update(p).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from(table).insert(p as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [table] });
      setOpen(false); setEditing(null);
      toast.success("Сохранено");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: [table] }); toast.success("Удалено"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    if (!name) return toast.error("Укажите название");
    upsert.mutate({
      name,
      sort_order: Number(fd.get("sort_order") ?? 0) || 0,
      is_active: fd.get("is_active") === "on",
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">{title}: {data.length}</div>
        {isAdmin && (
          <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
            <DialogTrigger asChild><Button size="sm"><Plus className="mr-2 h-4 w-4" />Добавить</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{editing ? "Редактировать" : "Новая запись"}</DialogTitle></DialogHeader>
              <form onSubmit={submit} className="space-y-3">
                <div><Label>Название</Label><Input name="name" defaultValue={editing?.name ?? ""} required /></div>
                <div><Label>Порядок</Label><Input name="sort_order" type="number" defaultValue={editing?.sort_order ?? 0} /></div>
                <div className="flex items-center gap-2">
                  <Switch name="is_active" defaultChecked={editing?.is_active ?? true} />
                  <Label>Активен</Label>
                </div>
                <DialogFooter><Button type="submit" disabled={upsert.isPending}>Сохранить</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Название</TableHead><TableHead className="w-24">Порядок</TableHead><TableHead className="w-24">Статус</TableHead><TableHead className="w-24" />
          </TableRow></TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Загрузка…</TableCell></TableRow>}
            {!isLoading && data.length === 0 && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Пусто</TableCell></TableRow>}
            {data.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>{r.sort_order}</TableCell>
                <TableCell>{r.is_active ? <span className="text-emerald-600">Активен</span> : <span className="text-muted-foreground">Скрыт</span>}</TableCell>
                <TableCell className="text-right">
                  {isAdmin && <>
                    <Button size="icon" variant="ghost" onClick={() => { setEditing(r); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => { if (confirm("Удалить?")) del.mutate(r.id); }}><Trash2 className="h-4 w-4" /></Button>
                  </>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function TagsPanel() {
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Tag | null>(null);

  const { data = [], isLoading } = useQuery({
    queryKey: ["tags"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tags").select("*").order("name");
      if (error) throw error;
      return data as Tag[];
    },
  });

  const upsert = useMutation({
    mutationFn: async (p: Partial<Tag>) => {
      if (editing) {
        const { error } = await supabase.from("tags").update(p).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("tags").insert(p as never);
        if (error) throw error;
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tags"] }); setOpen(false); setEditing(null); toast.success("Сохранено"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("tags").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tags"] }); toast.success("Удалено"); },
  });

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    if (!name) return toast.error("Укажите название");
    upsert.mutate({ name, color: String(fd.get("color") ?? "#64748b") });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">Тегов: {data.length}</div>
        {isAdmin && (
          <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
            <DialogTrigger asChild><Button size="sm"><Plus className="mr-2 h-4 w-4" />Новый тег</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{editing ? "Редактировать тег" : "Новый тег"}</DialogTitle></DialogHeader>
              <form onSubmit={submit} className="space-y-3">
                <div><Label>Название</Label><Input name="name" defaultValue={editing?.name ?? ""} required /></div>
                <div><Label>Цвет</Label><Input name="color" type="color" defaultValue={editing?.color ?? "#64748b"} className="h-10 w-24 p-1" /></div>
                <DialogFooter><Button type="submit" disabled={upsert.isPending}>Сохранить</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>
      <div className="flex flex-wrap gap-2 rounded-lg border bg-card p-4">
        {isLoading && <span className="text-muted-foreground">Загрузка…</span>}
        {!isLoading && data.length === 0 && <span className="text-muted-foreground">Тегов пока нет</span>}
        {data.map((t) => (
          <div key={t.id} className="group inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm" style={{ borderColor: t.color, color: t.color }}>
            <TagIcon className="h-3 w-3" />
            <span className="text-foreground">{t.name}</span>
            {isAdmin && (
              <>
                <button type="button" className="opacity-50 hover:opacity-100" onClick={() => { setEditing(t); setOpen(true); }}><Pencil className="h-3 w-3" /></button>
                <button type="button" className="opacity-50 hover:opacity-100" onClick={() => { if (confirm("Удалить тег?")) del.mutate(t.id); }}><Trash2 className="h-3 w-3" /></button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CrmReferences() {
  const isAdmin = useIsAdmin();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Справочники</h1>
        <p className="text-sm text-muted-foreground">
          Источники лидов, отрасли и теги. {isAdmin ? "У вас права администратора." : "Только просмотр — редактирование доступно администратору."}
        </p>
      </div>
      <Tabs defaultValue="sources">
        <TabsList>
          <TabsTrigger value="sources">Источники лидов</TabsTrigger>
          <TabsTrigger value="industries">Отрасли</TabsTrigger>
          <TabsTrigger value="tags">Теги</TabsTrigger>
        </TabsList>
        <TabsContent value="sources" className="pt-4"><RefTable table="lead_sources" title="Источников" /></TabsContent>
        <TabsContent value="industries" className="pt-4"><RefTable table="industries" title="Отраслей" /></TabsContent>
        <TabsContent value="tags" className="pt-4"><TagsPanel /></TabsContent>
      </Tabs>
    </div>
  );
}
