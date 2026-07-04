import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Handshake, Target, Users, CheckSquare, TrendingUp, DollarSign } from "lucide-react";
import { DEAL_STAGES } from "@/lib/crm-constants";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Дашборд — CRM" }] }),
  component: DashboardPage,
});

function DashboardPage() {
  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const [leads, deals, contacts, tasks] = await Promise.all([
        supabase.from("leads").select("id", { count: "exact", head: true }),
        supabase.from("deals").select("id, amount, stage"),
        supabase.from("contacts").select("id", { count: "exact", head: true }),
        supabase.from("tasks").select("id", { count: "exact", head: true }).eq("status", "open"),
      ]);
      const dealRows = deals.data ?? [];
      const total = dealRows.reduce((s: number, d) => s + Number(d.amount ?? 0), 0);
      const won = dealRows.filter((d) => d.stage === "won").reduce((s: number, d) => s + Number(d.amount ?? 0), 0);
      return {
        leadsCount: leads.count ?? 0,
        dealsCount: dealRows.length,
        contactsCount: contacts.count ?? 0,
        openTasks: tasks.count ?? 0,
        pipeline: total,
        won,
        byStage: DEAL_STAGES.map((s) => ({
          ...s,
          count: dealRows.filter((d) => d.stage === s.value).length,
          amount: dealRows.filter((d) => d.stage === s.value).reduce((sum: number, d) => sum + Number(d.amount ?? 0), 0),
        })),
      };
    },
  });

  const fmt = (n: number) => new Intl.NumberFormat("ru-RU").format(n) + " ₽";

  const kpis = [
    { label: "Лиды", value: stats?.leadsCount ?? 0, icon: Target, color: "text-blue-600" },
    { label: "Сделки", value: stats?.dealsCount ?? 0, icon: Handshake, color: "text-violet-600" },
    { label: "Контакты", value: stats?.contactsCount ?? 0, icon: Users, color: "text-emerald-600" },
    { label: "Активные задачи", value: stats?.openTasks ?? 0, icon: CheckSquare, color: "text-orange-600" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Дашборд</h1>
        <p className="text-sm text-muted-foreground">Обзор ваших продаж и активностей</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardContent className="flex items-center justify-between pt-6">
              <div>
                <div className="text-sm text-muted-foreground">{k.label}</div>
                <div className="text-2xl font-semibold">{k.value}</div>
              </div>
              <k.icon className={`h-8 w-8 ${k.color}`} />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><TrendingUp className="h-4 w-4" /> Воронка сделок</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {stats?.byStage.map((s) => (
              <div key={s.value} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${s.dot}`} />{s.label}</span>
                  <span className="text-muted-foreground">{s.count} · {fmt(s.amount)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full ${s.bar}`} style={{ width: `${Math.min(100, (s.count / Math.max(1, stats.dealsCount)) * 100)}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><DollarSign className="h-4 w-4" /> Финансы</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="text-sm text-muted-foreground">Общий объём воронки</div>
              <div className="text-3xl font-semibold">{fmt(stats?.pipeline ?? 0)}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Успешно закрыто</div>
              <div className="text-3xl font-semibold text-emerald-600">{fmt(stats?.won ?? 0)}</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
