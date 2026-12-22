import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Copy,
  Loader2,
  MessageCircle,
  Sparkles,
  Target,
  TrendingUp,
  Check,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  addDaysToKey,
  buildWeeklyReportFallback,
  CATEGORY_KEYS,
  CATEGORY_META,
  formatWhatsAppNumber,
  getTodayKey,
  isTaskOverdue,
  normalizeCategory,
  PRIORITY_LABELS,
  type TaskRecord,
  type UserProfile,
} from "@/lib/tasky-types";

interface AnalyticsViewProps {
  tasks: TaskRecord[];
  profile: UserProfile | null;
  displayName: string;
}

interface AIInsightResult {
  summary: string;
  strength: string;
  bottleneck: string;
  recommendations: string[];
  weeklyGoal: string;
}

interface AIPriorityResult {
  headline: string;
  items: Array<{ title: string; reason: string; suggestedBlock: string }>;
}

const PRIORITY_COLORS = {
  high: "#fb7185",
  medium: "#fbbf24",
  low: "#4ade80",
};

export function AnalyticsView({ tasks, profile, displayName }: AnalyticsViewProps) {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [insight, setInsight] = useState<AIInsightResult | null>(null);

  const [prioLoading, setPrioLoading] = useState(false);
  const [priorityPlan, setPriorityPlan] = useState<AIPriorityResult | null>(null);

  const [reportLoading, setReportLoading] = useState(false);
  const [whatsappReport, setWhatsappReport] = useState<string>(() =>
    buildWeeklyReportFallback(displayName, tasks),
  );
  const [copied, setCopied] = useState(false);

  const metrics = useMemo(() => {
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === "done").length;
    const inProgress = tasks.filter((t) => t.status === "in_progress").length;
    const pending = total - done;
    const overdue = tasks.filter((t) => isTaskOverdue(t)).length;
    const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

    const byCategory = CATEGORY_KEYS.map((cat) => {
      const catTasks = tasks.filter((t) => normalizeCategory(t.category) === cat);
      return {
        key: cat,
        label: CATEGORY_META[cat].label,
        color: CATEGORY_META[cat].colorHex,
        count: catTasks.length,
        done: catTasks.filter((t) => t.status === "done").length,
      };
    }).filter((c) => c.count > 0);

    const byPriority = (["high", "medium", "low"] as const).map((prio) => {
      const list = tasks.filter((t) => t.priority === prio);
      return {
        key: prio,
        label: PRIORITY_LABELS[prio],
        color: PRIORITY_COLORS[prio],
        count: list.length,
        done: list.filter((t) => t.status === "done").length,
      };
    });

    // Weekly trend across the last 7 days by dueDate (live real Firestore records)
    const today = getTodayKey();
    const weeklyTrend = Array.from({ length: 7 }, (_, i) => {
      const dateKey = addDaysToKey(today, i - 6);
      const dayTasks = tasks.filter((t) => t.dueDate === dateKey);
      const shortDay = new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
        .format(new Date(`${dateKey}T12:00:00`))
        .replace(".", "");
      return {
        day: shortDay,
        total: dayTasks.length,
        concluidas: dayTasks.filter((t) => t.status === "done").length,
      };
    });

    return {
      total,
      done,
      inProgress,
      pending,
      overdue,
      completionRate,
      byCategory,
      byPriority,
      weeklyTrend,
    };
  }, [tasks]);

  const buildPayload = (mode: "analytics" | "whatsapp_report" | "smart_prioritize") => ({
    mode,
    displayName,
    stats: {
      total: metrics.total,
      done: metrics.done,
      pending: metrics.pending,
      inProgress: metrics.inProgress,
      overdue: metrics.overdue,
      completionRate: metrics.completionRate,
      byCategory: metrics.byCategory.map(({ label, count, done }) => ({ label, count, done })),
      byPriority: metrics.byPriority.map(({ label, count, done }) => ({ label, count, done })),
    },
    sampleTasks: tasks.slice(0, 30).map((t) => ({
      title: t.title,
      category: CATEGORY_META[normalizeCategory(t.category)].label,
      priority: PRIORITY_LABELS[t.priority],
      status: t.status,
      dueDate: t.dueDate,
    })),
  });

  const handleAnalyzeWithAI = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/ai/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload("analytics")),
      });
      const data = (await res.json()) as AIInsightResult & { error?: string };
      if (!res.ok) {
        setAiError(data.error ?? "Não foi possível obter insights da IA.");
        return;
      }
      setInsight(data);
    } catch {
      setAiError("Erro de rede ao consultar a inteligência artificial.");
    } finally {
      setAiLoading(false);
    }
  };

  const handlePrioritizeWithAI = async () => {
    setPrioLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/ai/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload("smart_prioritize")),
      });
      const data = (await res.json()) as AIPriorityResult & { error?: string };
      if (!res.ok) {
        setAiError(data.error ?? "Não foi possível priorizar suas tarefas com IA.");
        return;
      }
      setPriorityPlan(data);
    } catch {
      setAiError("Erro de rede ao priorizar com IA.");
    } finally {
      setPrioLoading(false);
    }
  };

  const handleGenerateWhatsAppReport = async (withAI: boolean) => {
    if (!withAI) {
      setWhatsappReport(buildWeeklyReportFallback(displayName, tasks));
      toast.success("Relatório atualizado com dados em tempo real.");
      return;
    }
    setReportLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/ai/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload("whatsapp_report")),
      });
      const data = (await res.json()) as { reportText?: string; error?: string };
      if (!res.ok || !data.reportText) {
        setAiError(data.error ?? "Falha ao gerar relatório com IA.");
        return;
      }
      setWhatsappReport(data.reportText);
      toast.success("Relatório semanal gerado pela IA.");
    } catch {
      setAiError("Erro de rede ao gerar relatório.");
    } finally {
      setReportLoading(false);
    }
  };

  const handleCopyReport = async () => {
    try {
      await navigator.clipboard.writeText(whatsappReport);
      setCopied(true);
      toast.success("Relatório copiado!");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  const cleanWhatsAppPhone = formatWhatsAppNumber(profile?.whatsappPhone);
  const whatsappUrl = cleanWhatsAppPhone
    ? `https://wa.me/${cleanWhatsAppPhone}?text=${encodeURIComponent(whatsappReport)}`
    : `https://wa.me/?text=${encodeURIComponent(whatsappReport)}`;

  return (
    <div className="animate-ios-view space-y-6">
      {/* Top KPI Row */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground">Taxa de conclusão</p>
          <p className="mt-1 font-mono text-2xl font-bold text-primary tabular-nums sm:text-3xl">
            {metrics.completionRate}%
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${metrics.completionRate}%` }}
            />
          </div>
        </div>

        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground">Concluídas</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums sm:text-3xl">
            {metrics.done}
          </p>
          <p className="mt-2 text-xs text-muted-foreground tabular-nums">
            de {metrics.total} tarefas
          </p>
        </div>

        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground">Em progresso</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums sm:text-3xl">
            {metrics.inProgress}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">atividades ativas</p>
        </div>

        <div className="liquid-glass rounded-2xl p-4">
          <p className="text-xs text-muted-foreground">Em atraso</p>
          <p className="mt-1 font-mono text-2xl font-bold text-red-600 dark:text-red-400 tabular-nums sm:text-3xl">
            {metrics.overdue}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">requerem atenção</p>
        </div>
      </section>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Weekly Trend Area Chart */}
        <section className="liquid-glass rounded-3xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-foreground">
                Evolução dos últimos 7 dias
              </h2>
              <p className="text-xs text-muted-foreground">
                Tarefas agendadas versus concluídas por dia
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.weeklyTrend} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#60a5fa" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#60a5fa" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="gradDone" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4ade80" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#4ade80" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.14} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="currentColor" opacity={0.6} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="currentColor" opacity={0.6} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "14px",
                    backgroundColor: "var(--popover)",
                    border: "1px solid var(--border)",
                    color: "var(--foreground)",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  name="Total"
                  stroke="#60a5fa"
                  strokeWidth={2}
                  fill="url(#gradTotal)"
                />
                <Area
                  type="monotone"
                  dataKey="concluidas"
                  name="Concluídas"
                  stroke="#4ade80"
                  strokeWidth={2.5}
                  fill="url(#gradDone)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Priority Pie Chart */}
        <section className="liquid-glass rounded-3xl p-5 lg:col-span-5">
          <div className="mb-3">
            <h2 className="font-display text-base font-semibold text-foreground">
              Distribuição por prioridade
            </h2>
            <p className="text-xs text-muted-foreground">Equilíbrio de urgência</p>
          </div>
          {metrics.total === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">
              Adicione tarefas para visualizar o gráfico.
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.byPriority.filter((p) => p.count > 0)}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={42}
                      outerRadius={66}
                      paddingAngle={3}
                    >
                      {metrics.byPriority
                        .filter((p) => p.count > 0)
                        .map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5 text-xs">
                {metrics.byPriority.map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-foreground">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      {item.label}
                    </span>
                    <span className="font-mono font-semibold text-muted-foreground tabular-nums">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Category Bar Chart */}
        <section className="liquid-glass rounded-3xl p-5 lg:col-span-12">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-foreground">
              Desempenho por categoria
            </h2>
            <p className="text-xs text-muted-foreground">
              Compare o volume total e o concluído em cada área
            </p>
          </div>
          {metrics.byCategory.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Nenhuma categoria registrada ainda.
            </p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={metrics.byCategory}
                  margin={{ top: 4, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="currentColor" opacity={0.65} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="currentColor" opacity={0.65} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      backgroundColor: "var(--popover)",
                      border: "1px solid var(--border)",
                      color: "var(--foreground)",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" name="Total" radius={[8, 8, 0, 0]} fill="#22c55e" opacity={0.35} />
                  <Bar dataKey="done" name="Concluídas" radius={[8, 8, 0, 0]} fill="#4ade80" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Gemini AI Coach */}
      <section className="liquid-glass rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              Inteligência de produtividade
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Diagnóstico real do seu progresso e priorização sugerida para hoje com IA.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={aiLoading || tasks.length === 0}
              onClick={() => void handleAnalyzeWithAI()}
              className="spring-press inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Analisar com IA
            </button>
            <button
              type="button"
              disabled={prioLoading || metrics.pending === 0}
              onClick={() => void handlePrioritizeWithAI()}
              className="spring-press inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-50 whitespace-nowrap"
            >
              {prioLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Target className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              )}
              Priorizar meu dia
            </button>
          </div>
        </div>

        {aiError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{aiError}</span>
          </div>
        )}

        {insight && (
          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-border pt-5 md:grid-cols-2">
            <div className="space-y-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Resumo</p>
                <p className="mt-1 text-sm leading-relaxed text-foreground">{insight.summary}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Ponto forte
                </p>
                <p className="mt-0.5 text-sm text-foreground">{insight.strength}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  Principal gargalo
                </p>
                <p className="mt-0.5 text-sm text-foreground">{insight.bottleneck}</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Recomendações práticas</p>
                <ul className="mt-1.5 space-y-1.5 text-sm text-foreground">
                  {insight.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-mono text-xs text-primary tabular-nums">
                        {idx + 1}.
                      </span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="border-t border-border pt-3">
                <p className="text-xs font-medium text-primary">Meta da semana</p>
                <p className="mt-0.5 text-sm font-medium text-foreground">{insight.weeklyGoal}</p>
              </div>
            </div>
          </div>
        )}

        {priorityPlan && (
          <div className="mt-5 border-t border-border pt-5">
            <p className="text-sm font-semibold text-foreground">{priorityPlan.headline}</p>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              {priorityPlan.items.map((item, idx) => (
                <div key={idx} className="rounded-2xl border border-border bg-background/60 p-3.5">
                  <p className="font-mono text-[11px] text-primary tabular-nums">
                    Prioridade {idx + 1} · {item.suggestedBlock}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.reason}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Weekly WhatsApp Productivity Report */}
      <section className="liquid-glass rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
              <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Relatório semanal no WhatsApp
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {profile?.whatsappPhone
                ? `Destino configurado: ${profile.whatsappPhone}`
                : "Adicione seu número em Configurações para envio direto em 1 toque."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleGenerateWhatsAppReport(false)}
              className="spring-press min-h-[40px] rounded-xl border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              Atualizar resumo
            </button>
            <button
              type="button"
              disabled={reportLoading}
              onClick={() => void handleGenerateWhatsAppReport(true)}
              className="spring-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {reportLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Escrever com IA
            </button>
          </div>
        </div>

        <textarea
          rows={7}
          value={whatsappReport}
          onChange={(e) => setWhatsappReport(e.target.value)}
          aria-label="Prévia do relatório semanal para WhatsApp"
          className="mt-4 w-full resize-y rounded-2xl border border-input bg-background/70 p-4 font-mono text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />

        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="spring-press inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-accent"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copiado" : "Copiar texto"}
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="spring-press inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Enviar no WhatsApp
          </a>
        </div>
      </section>
    </div>
  );
}
