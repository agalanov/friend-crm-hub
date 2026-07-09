import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

const db = supabase as unknown as { from: (t: string) => ReturnType<typeof supabase.from> };

type Row = { id: string; name?: string; full_name?: string; color: string; is_active: boolean; specialization?: string | null };

function RefTable({ table, title, hasFullName = false }: { table: "cabinets" | "executors"; title: string; hasFullName?: boolean }) {
  const qc = useQueryClient();
  const key = ["ref", table];
  const { data: rows = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data } = await db.from(table).select("*").order("sort_order");
      return (data ?? []) as Row[];
    },
  });

  const add = useMutation({
    mutationFn: async (payload: Partial<Row>) => {
      const { error } = await db.from(table).insert(payload as never);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); toast.success("Добавлено"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await db.from(table).delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); toast.success("Удалено"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const nameField = hasFullName ? "full_name" : "name";
    const name = String(fd.get(nameField) ?? "").trim();
    if (!name) return;
    const payload: Partial<Row> = { color: String(fd.get("color") ?? "#6366f1") };
    if (hasFullName) { payload.full_name = name; payload.specialization = String(fd.get("specialization") ?? "") || null; }
    else payload.name = name;
    add.mutate(payload);
    (e.target as HTMLFormElement).reset();
  };

  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={submit} className="flex flex-wrap gap-2">
          <Input name={hasFullName ? "full_name" : "name"} placeholder={hasFullName ? "ФИО" : "Название"} className="flex-1 min-w-40" />
          {hasFullName && <Input name="specialization" placeholder="Специализация" className="flex-1 min-w-40" />}
          <Input name="color" type="color" defaultValue="#6366f1" className="w-16 p-1" />
          <Button type="submit"><Plus className="mr-1 h-4 w-4" />Добавить</Button>
        </form>
        <Table>
          <TableHeader><TableRow><TableHead>Название</TableHead>{hasFullName && <TableHead>Специализация</TableHead>}<TableHead className="w-16" /></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={hasFullName ? 3 : 2} className="text-center text-muted-foreground py-4">Пусто</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: r.color }} />{hasFullName ? r.full_name : r.name}</TableCell>
                {hasFullName && <TableCell className="text-muted-foreground">{r.specialization ?? "—"}</TableCell>}
                <TableCell className="text-right"><Button size="icon" variant="ghost" onClick={() => del.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export function ClinicalDirectory() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Клинические справочники</h1>
        <p className="text-sm text-muted-foreground">Кабинеты и исполнители — используются в расписании</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <RefTable table="cabinets" title="Кабинеты" />
        <RefTable table="executors" title="Исполнители" hasFullName />
      </div>
    </div>
  );
}
