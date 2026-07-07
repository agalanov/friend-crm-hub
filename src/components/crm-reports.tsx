import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend,
  Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { DEAL_STAGES, formatMoney } from "@/lib/crm-constants";
import { TrendingUp, TrendingDown, Target, Handshake, DollarSign, Percent, Users } from "lucide-react";

type Deal = {
  id: string; title: string; amount: number; currency: string;
  stage: string; probability: number;
  expected_close_date: string | null;
  owner_id: string; created_at: string; updated_at: string;
};
type Lead = { id: string; status: string; owner_id: string; created_at: string };
type Task = { id: string; status: string; owner_id: string; due_at: string | null; created_at: string };
type Profile = { id: string; full_name: string | null; email: string | null; avatar_url: string | null };

const PERIODS = [
  { value: "30", label: "30 дней" },
  { value: "90", label: "90 дней" },
  { value: "180", label: "6 месяцев" },
  { value: "365", label: "12 месяцев" },
];

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (k: string) => {
  const [y, m] = k.split("-");
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("ru-RU", { month: "short", year: "2-digit" });
};

export function CrmReports() {
  const [period, setPeriod] = useState("90");
  const days = Number(period);
  const since = useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString();
  }, [days]);

  const { data: deals = [] } = useQuery({
    queryKey: ["reports-deals"],
    queryFn: async () => {
      const { data, error } = await supabase.from("deals").select("*");
      if (error) throw error;
      return data as Deal[];
    },
  });
  const { data: leads = [] } = useQuery({
    queryKey: ["reports-leads"],
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("id, status, owner_id, created_at");
      if (error) throw error;
      return data as Lead[];
    },
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["reports-tasks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks").select("id, status, owner_id, due_at, created_at");
      if (error) throw error;
      return data as Task[];
    },
  });
  const { data: profiles = [] } = useQuery({
    queryKey: ["reports-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email, avatar_url");
      if (error) throw error;
      return data as Profile[];
    },
  });

  const profileName = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    return p?.full_name || p?.email || "—";
  };

  // Динамика сделок: по месяцам за период — созданные / выигранные / проигранные
  const dynamics = useMemo(() => {
    const buckets = new Map<string, { month: string; created: number; won: number; lost: number; wonAmount: number }>();
    const from = new Date(since);
    for (let d = new Date(from); d <= new Date(); d.setMonth(d.getMonth() + 1)) {
      const k = monthKey(d);
      buckets.set(k, { month: monthLabel(k), created: 0, won: 0, lost: 0, wonAmount: 0 });
    }
    deals.forEach((d) => {
      const created = new Date(d.created_at);
      if (created >= from) {
        const k = monthKey(created);
        const b = buckets.get(k); if (b) b.created += 1;
      }
      if (d.stage === "won" || d.stage === "lost") {
        const closed = new Date(d.updated_at);
        if (closed >= from) {
          const k = monthKey(closed);
          const b = buckets.get(k);
          if (b) {
            if (d.stage === "won") { b.won += 1; b.wonAmount += Number(d.amount ?? 0); }
            else b.lost += 1;
          }
        }
      }
    });
    return Array.from(buckets.values());
  }, [deals, since]);

  // Прогноз поступлений: по expected_close_date (открытые сделки), взвешенно по probability
  const forecast = useMemo(() => {
    const buckets = new Map<string, { month: string; weighted: number; total: number; count: number }>();
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const k = monthKey(d);
      buckets.set(k, { month: monthLabel(k), weighted: 0, total: 0, count: 0 });
    }
    deals.forEach((d) => {
      if (!d.expected_close_date || d.stage === "won" || d.stage === "lost") return;
      const date = new Date(d.expected_close_date);
      const k = monthKey(date);
      const b = buckets.get(k);
      if (b) {
        const amt = Number(d.amount ?? 0);
        b.total += amt;
        b.weighted += amt * (Number(d.probability ?? 0) / 100);
        b.count += 1;
      }
    });
    return Array.from(buckets.values());
  }, [deals]);

  // Конверсия по стадиям
  const stageFunnel = useMemo(() => {
    return DEAL_STAGES.filter((s) => s.value !== "lost").map((s) => {
      const list = deals.filter((d) => d.stage === s.value);
      return {
        stage: s.label, value: s.value, count: list.length,
        amount: list.reduce((a, d) => a + Number(d.amount ?? 0), 0),
        color: s.value === "won" ? "#10b981" : "#6366f1",
      };
    });
  }, [deals]);

  const leadsConversion = useMemo(() => {
    const total = leads.length || 1;
    const converted = leads.filter((l) => l.status === "converted").length;
    const rejected = leads.filter((l) => l.status === "rejected").length;
    const inWork = total - converted - rejected;
    return { total: leads.length, converted, rejected, inWork, rate: (converted / total) * 100 };
  }, [leads]);

  const dealsConversion = useMemo(() => {
    const closed = deals.filter((d) => d.stage === "won" || d.stage === "lost");
    const won = deals.filter((d) => d.stage === "won");
    const rate = closed.length ? (won.length / closed.length) * 100 : 0;
    return { total: deals.length, won: won.length, closed: closed.length, rate };
  }, [deals]);

  // По сотрудникам
  const bySales = useMemo(() => {
    const map = new Map<string, {
      id: string; name: string;
      dealsOpen: number; dealsWon: number; dealsLost: number;
      pipeline: number; won: number;
      leads: number; leadsConverted: number;
      tasksOpen: number; tasksDone: number;
    }>();
    const get = (id: string) => {
      if (!map.has(id)) map.set(id, {
        id, name: profileName(id),
        dealsOpen: 0, dealsWon: 0, dealsLost: 0,
        pipeline: 0, won: 0,
        leads: 0, leadsConverted: 0,
        tasksOpen: 0, tasksDone: 0,
      });
      return map.get(id)!;
    };
    deals.forEach((d) => {
      const r = get(d.owner_id);
      if (d.stage === "won") { r.dealsWon++; r.won += Number(d.amount ?? 0); }
      else if (d.stage === "lost") r.dealsLost++;
      else { r.dealsOpen++; r.pipeline += Number(d.amount ?? 0); }
    });
    leads.forEach((l) => {
      const r = get(l.owner_id);
      r.leads++;
      if (l.status === "converted") r.leadsConverted++;
    });
    tasks.forEach((t) => {
      const r = get(t.owner_id);
      if (t.status === "done") r.tasksDone++;
      else if (t.status === "open") r.tasksOpen++;
    });
    return Array.from(map.values()).sort((a, b) => b.won - a.won);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deals, leads, tasks, profiles]);

  const totalPipeline = deals.filter((d) => d.stage !== "won" && d.stage !== "lost").reduce((a, d) => a + Number(d.amount ?? 0), 0);
  const totalWon = deals.filter((d) => d.stage === "won").reduce((a, d) => a + Number(d.amount ?? 0), 0);
  const weightedForecast = deals
    .filter((d) => d.stage !== "won" && d.stage !== "lost")
    .reduce((a, d) => a + Number(d.amount ?? 0) * (Number(d.probability ?? 0) / 100), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Отчёты</h1>
          <p className="text-sm text-muted-foreground">Аналитика продаж, прогнозы и эффективность команды</p>
        </div>
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PERIODS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Воронка" value={formatMoney(totalPipeline)} icon={Handshake} color="text-indigo-600" />
        <KpiCard label="Выиграно" value={formatMoney(totalWon)} icon={DollarSign} color="text-emerald-600" />
        <KpiCard label="Взвешенный прогноз" value={formatMoney(weightedForecast)} icon={TrendingUp} color="text-blue-600" />
        <KpiCard label="Конверсия сделок" value={`${dealsConversion.rate.toFixed(1)}%`} icon={Percent} color="text-amber-600" />
      </div>

      <Tabs defaultValue="dynamics">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="dynamics">Динамика сделок</TabsTrigger>
          <TabsTrigger value="forecast">Прогноз поступлений</TabsTrigger>
          <TabsTrigger value="conversion">Конверсия</TabsTrigger>
          <TabsTrigger value="sales">Дашборд сотрудника</TabsTrigger>
          <TabsTrigger value="manager">Дашборд руководителя</TabsTrigger>
        </TabsList>

        <TabsContent value="dynamics" className="space-y-4 mt-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Создано / Выиграно / Проиграно по месяцам</CardTitle></CardHeader>
            <CardContent style={{ height: 320 }}>
              <ResponsiveContainer>
                <BarChart data={dynamics}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="created" name="Создано" fill="#6366f1" />
                  <Bar dataKey="won" name="Выиграно" fill="#10b981" />
                  <Bar dataKey="lost" name="Проиграно" fill="#ef4444" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Сумма выигранных сделок</CardTitle></CardHeader>
            <CardContent style={{ height: 280 }}>
              <ResponsiveContainer>
                <AreaChart data={dynamics}>
                  <defs>
                    <linearGradient id="won" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.8} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: number) => formatMoney(v)} />
                  <Area type="monotone" dataKey="wonAmount" name="Выиграно, ₽" stroke="#10b981" fill="url(#won)" />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="forecast" className="space-y-4 mt-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Прогноз поступлений на 6 месяцев</CardTitle></CardHeader>
            <CardContent style={{ height: 320 }}>
              <ResponsiveContainer>
                <BarChart data={forecast}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: number) => formatMoney(v)} />
                  <Legend />
                  <Bar dataKey="total" name="Общая сумма" fill="#c7d2fe" />
                  <Bar dataKey="weighted" name="Взвешенно по вероятности" fill="#6366f1" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Детализация по месяцам</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Месяц</TableHead><TableHead>Сделок</TableHead>
                  <TableHead>Сумма</TableHead><TableHead>Взвешенно</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {forecast.map((f) => (
                    <TableRow key={f.month}>
                      <TableCell className="font-medium">{f.month}</TableCell>
                      <TableCell>{f.count}</TableCell>
                      <TableCell>{formatMoney(f.total)}</TableCell>
                      <TableCell className="text-indigo-600 font-medium">{formatMoney(f.weighted)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="conversion" className="space-y-4 mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Target className="h-4 w-4" /> Конверсия лидов</CardTitle></CardHeader>
              <CardContent>
                <div className="text-4xl font-semibold mb-4">{leadsConversion.rate.toFixed(1)}%</div>
                <div className="space-y-2 text-sm">
                  <Row label="Всего лидов" value={leadsConversion.total} />
                  <Row label="В работе" value={leadsConversion.inWork} />
                  <Row label="Конвертировано" value={leadsConversion.converted} accent="text-emerald-600" />
                  <Row label="Отклонено" value={leadsConversion.rejected} accent="text-rose-600" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Handshake className="h-4 w-4" /> Конверсия сделок</CardTitle></CardHeader>
              <CardContent>
                <div className="text-4xl font-semibold mb-4">{dealsConversion.rate.toFixed(1)}%</div>
                <div className="space-y-2 text-sm">
                  <Row label="Всего сделок" value={dealsConversion.total} />
                  <Row label="Закрыто" value={dealsConversion.closed} />
                  <Row label="Выиграно" value={dealsConversion.won} accent="text-emerald-600" />
                </div>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle className="text-base">Воронка по стадиям</CardTitle></CardHeader>
            <CardContent style={{ height: 320 }}>
              <ResponsiveContainer>
                <BarChart data={stageFunnel} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis type="number" fontSize={12} />
                  <YAxis type="category" dataKey="stage" fontSize={12} width={130} />
                  <Tooltip />
                  <Bar dataKey="count" name="Количество">
                    {stageFunnel.map((s, i) => <Cell key={i} fill={s.color} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sales" className="space-y-4 mt-4">
          <p className="text-sm text-muted-foreground">Показатели по каждому сотруднику отдела продаж</p>
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Сотрудник</TableHead>
                <TableHead>Лидов</TableHead>
                <TableHead>Конв.</TableHead>
                <TableHead>Открытых сделок</TableHead>
                <TableHead>Выиграно</TableHead>
                <TableHead>Воронка</TableHead>
                <TableHead>Сумма выигранных</TableHead>
                <TableHead>Задачи</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {bySales.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">Нет данных</TableCell></TableRow>
                )}
                {bySales.map((r) => {
                  const conv = r.leads ? ((r.leadsConverted / r.leads) * 100).toFixed(0) : "0";
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.name}</TableCell>
                      <TableCell>{r.leads}</TableCell>
                      <TableCell><Badge variant="secondary">{conv}%</Badge></TableCell>
                      <TableCell>{r.dealsOpen}</TableCell>
                      <TableCell className="text-emerald-600 font-medium">{r.dealsWon}</TableCell>
                      <TableCell>{formatMoney(r.pipeline)}</TableCell>
                      <TableCell className="font-medium">{formatMoney(r.won)}</TableCell>
                      <TableCell className="text-muted-foreground">{r.tasksDone} / {r.tasksOpen + r.tasksDone}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="manager" className="space-y-4 mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Users className="h-4 w-4" /> Выигранные сделки по сотрудникам</CardTitle></CardHeader>
              <CardContent style={{ height: 300 }}>
                <ResponsiveContainer>
                  <BarChart data={bySales}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" fontSize={11} interval={0} angle={-15} textAnchor="end" height={60} />
                    <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => formatMoney(v)} />
                    <Bar dataKey="won" name="Выиграно, ₽" fill="#10b981" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Распределение воронки</CardTitle></CardHeader>
              <CardContent style={{ height: 300 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={bySales.filter((r) => r.pipeline > 0)} dataKey="pipeline" nameKey="name" outerRadius={100} label>
                      {bySales.map((_, i) => <Cell key={i} fill={["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"][i % 6]} />)}
                    </Pie>
                    <Tooltip formatter={(v: number) => formatMoney(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle className="text-base">Сводка команды</CardTitle></CardHeader>
            <CardContent style={{ height: 300 }}>
              <ResponsiveContainer>
                <LineChart data={dynamics}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="created" name="Создано" stroke="#6366f1" strokeWidth={2} />
                  <Line type="monotone" dataKey="won" name="Выиграно" stroke="#10b981" strokeWidth={2} />
                  <Line type="monotone" dataKey="lost" name="Проиграно" stroke="#ef4444" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function KpiCard({ label, value, icon: Icon, color }: { label: string; value: string; icon: React.ComponentType<{ className?: string }>; color: string }) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between pt-6">
        <div>
          <div className="text-sm text-muted-foreground">{label}</div>
          <div className="text-xl font-semibold">{value}</div>
        </div>
        <Icon className={`h-8 w-8 ${color}`} />
      </CardContent>
    </Card>
  );
}

function Row({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="flex justify-between border-b py-1 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-medium ${accent ?? ""}`}>{value}</span>
    </div>
  );
}
