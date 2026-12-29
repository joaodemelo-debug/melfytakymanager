import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Columns3,
  Inbox,
  List,
  Menu,
  Moon,
  Plus,
  ReceiptText,
  Search,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  addDaysIso,
  addMonthsIso,
  formatBRL,
  formatShortDate,
  getTodayIso,
  isFinanceTaskOverdue,
  makeId,
  TAG_META,
  type AiQuotaState,
  type FinanceAiAction,
  type FinanceBlock,
  type FinanceTag,
  type FinanceTask,
  type FinanceTaskStatus,
  type FinanceViewMode,
  type LedgerEntry,
} from "@/lib/finance-types";
import { financeTaskService, getAiQuota } from "@/lib/finance-task-service";
import { FinanceListView } from "./FinanceListView";
import { FinanceKanbanView } from "./FinanceKanbanView";
import { FinanceCalendarView } from "./FinanceCalendarView";
import { FinanceTaskDrawer } from "./FinanceTaskDrawer";
import { FinanceAiModal } from "./FinanceAiModal";

type SidebarFilter = "all" | "today" | "overdue" | FinanceTag;

const THEME_STORAGE_KEY = "tasky_theme_pref";

function applyResolvedTheme(next: "dark" | "light") {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", next);
  if (next === "dark") root.classList.add("dark");
  else root.classList.remove("dark");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", next === "dark" ? "#050c07" : "#f3f5ee");
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage failures
  }
}

export function FinanceWorkspace() {
  const [tasks, setTasks] = useState<FinanceTask[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<FinanceViewMode>("list");
  const [filter, setFilter] = useState<SidebarFilter>("all");
  const [search, setSearch] = useState("");
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [ledgerDrawerOpen, setLedgerDrawerOpen] = useState(false);

  // Theme state (syncs both data-theme and .dark)
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window === "undefined") return "dark";
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // ignore
    }
    return "dark";
  });

  // AI Assistant Modal state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInitialTab, setAiInitialTab] = useState<FinanceAiAction>("prioritize");
  const [aiTargetTask, setAiTargetTask] = useState<FinanceTask | null>(null);
  const [quota, setQuota] = useState<AiQuotaState>(() => getAiQuota());

  useEffect(() => {
    applyResolvedTheme(theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    void Promise.all([financeTaskService.listTasks(), financeTaskService.listLedgerEntries()]).then(
      ([loadedTasks, loadedLedger]) => {
        if (!active) return;
        setTasks(loadedTasks);
        setLedger(loadedLedger);
        setQuota(getAiQuota());
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const refreshQuota = () => setQuota(getAiQuota());

  const activeTask = useMemo(
    () => tasks.find((t) => t.id === activeTaskId) ?? null,
    [tasks, activeTaskId],
  );

  const todayIso = getTodayIso();

  const summary = useMemo(() => {
    const openTasks = tasks.filter((t) => t.status !== "done");
    const openImpact = openTasks.reduce((sum, t) => sum + (t.estimatedImpact || 0), 0);
    const overdueCount = tasks.filter((t) => isFinanceTaskOverdue(t)).length;
    const dueTodayCount = openTasks.filter((t) => t.dueDate === todayIso).length;
    const ledgerTotal = ledger.reduce((sum, e) => sum + (e.amount || 0), 0);
    return {
      openCount: openTasks.length,
      openImpact,
      overdueCount,
      dueTodayCount,
      ledgerTotal,
    };
  }, [tasks, ledger, todayIso]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (filter === "today" && t.dueDate !== todayIso) return false;
      if (filter === "overdue" && !isFinanceTaskOverdue(t)) return false;
      if ((filter === "conta" || filter === "cartao" || filter === "meta") && t.tag !== filter) {
        return false;
      }
      if (q) {
        const hay = [t.title, TAG_META[t.tag].label, ...t.blocks.map((b) => b.text)]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, filter, search, todayIso]);

  const openAiModal = (tab: FinanceAiAction, task: FinanceTask | null = null) => {
    setAiInitialTab(tab);
    setAiTargetTask(task);
    setAiOpen(true);
  };

  const handleCreateTask = async (options?: {
    title?: string;
    status?: FinanceTaskStatus;
    dueDate?: string;
    tag?: FinanceTag;
    openDrawer?: boolean;
  }) => {
    const created = await financeTaskService.createTask({
      title: options?.title ?? "Nova tarefa financeira",
      status: options?.status ?? "todo",
      dueDate: options?.dueDate ?? todayIso,
      tag: options?.tag ?? (filter === "cartao" || filter === "meta" ? filter : "conta"),
      estimatedImpact: 0,
      recurrence: "none",
    });
    setTasks((prev) => [...prev, created]);
    if (options?.openDrawer !== false) {
      setActiveTaskId(created.id);
    }
    return created;
  };

  const handleUpdateTask = async (
    id: string,
    patch: Partial<Omit<FinanceTask, "id" | "createdAt">>,
  ) => {
    const previous = tasks.find((t) => t.id === id);
    const updated = await financeTaskService.updateTask(id, patch);
    if (!updated) return;
    setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));

    // Feature #4: when a "conta" task transitions to done without a ledger entry yet, suggest launching it
    if (
      previous &&
      previous.status !== "done" &&
      updated.status === "done" &&
      updated.tag === "conta" &&
      !updated.ledgerEntryId
    ) {
      toast.success("Conta concluída!", {
        description: "Deseja lançar o pagamento no extrato financeiro?",
        action: {
          label: "Lançar com IA",
          onClick: () => openAiModal("suggest_ledger", updated),
        },
      });
    }

    // Simple recurrence helper: offer next cycle creation when a recurring task is done
    if (
      previous &&
      previous.status !== "done" &&
      updated.status === "done" &&
      updated.recurrence !== "none" &&
      updated.dueDate
    ) {
      const nextDate =
        updated.recurrence === "weekly"
          ? addDaysIso(updated.dueDate, 7)
          : addMonthsIso(updated.dueDate, 1);
      toast(`Tarefa recorrente (${updated.recurrence === "weekly" ? "semanal" : "mensal"})`, {
        description: `Criar próximo ciclo para ${formatShortDate(nextDate)}?`,
        action: {
          label: "Criar próxima",
          onClick: () => {
            void financeTaskService
              .createTask({
                title: updated.title,
                tag: updated.tag,
                dueDate: nextDate,
                recurrence: updated.recurrence,
                estimatedImpact: updated.estimatedImpact,
                blocks: updated.blocks.map((b) => ({
                  ...b,
                  id: makeId("blk"),
                  ...(b.type === "checklist" ? { checked: false } : {}),
                })),
              })
              .then((nextTask) => {
                setTasks((prev) => [...prev, nextTask]);
                toast.success("Próximo ciclo criado.");
              });
          },
        },
      });
    }
  };

  const handleToggleDone = (task: FinanceTask) => {
    const nextStatus: FinanceTaskStatus = task.status === "done" ? "todo" : "done";
    void handleUpdateTask(task.id, { status: nextStatus });
  };

  const handleDeleteTask = async (id: string) => {
    await financeTaskService.deleteTask(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
    if (activeTaskId === id) setActiveTaskId(null);
    toast.success("Tarefa removida.");
  };

  const handleApplyPrioritize = async (orderedTaskIds: string[]) => {
    const reordered = await financeTaskService.reorderTasks(orderedTaskIds);
    setTasks(reordered);
    toast.success("Ordem de foco aplicada!");
  };

  const handleApplyNewTasks = async (
    newItems: Array<{
      title: string;
      tag: FinanceTag;
      dueDate: string;
      estimatedImpact: number;
      recurrence: "none" | "weekly" | "monthly";
    }>,
  ) => {
    const created: FinanceTask[] = [];
    for (const item of newItems) {
      const task = await financeTaskService.createTask({
        title: item.title,
        tag: item.tag,
        dueDate: item.dueDate,
        estimatedImpact: item.estimatedImpact,
        recurrence: item.recurrence,
      });
      created.push(task);
    }
    setTasks((prev) => [...prev, ...created]);
    toast.success(`${created.length} tarefa(s) criada(s)!`);
  };

  const handleApplySubtasks = async (taskId: string, texts: string[]) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || texts.length === 0) return;
    const added: FinanceBlock[] = texts.map((text) => ({
      id: makeId("blk"),
      type: "checklist",
      text,
      checked: false,
    }));
    const trimmed = target.blocks.filter(
      (b) => !(b.type === "paragraph" && b.text.trim() === ""),
    );
    await handleUpdateTask(taskId, { blocks: [...trimmed, ...added] });
    toast.success(`${added.length} subtarefa(s) adicionada(s).`);
  };

  const handleApplyLedgerEntry = async (
    entry: Omit<LedgerEntry, "id" | "createdAt">,
    taskId?: string,
  ) => {
    const saved = await financeTaskService.addLedgerEntry(entry);
    setLedger((prev) => [saved, ...prev]);
    if (taskId) {
      const updated = await financeTaskService.updateTask(taskId, { ledgerEntryId: saved.id });
      if (updated) {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      }
    }
    toast.success(`Lançamento de ${formatBRL(saved.amount)} registrado no extrato.`);
  };

  const handleDeleteLedger = async (id: string) => {
    await financeTaskService.deleteLedgerEntry(id);
    setLedger((prev) => prev.filter((item) => item.id !== id));
    toast.success("Lançamento removido do extrato.");
  };

  const filterTitleMap: Record<SidebarFilter, string> = {
    all: "Todas as tarefas",
    today: "Vence hoje",
    overdue: "Atrasadas",
    conta: "Contas",
    cartao: "Cartão",
    meta: "Metas",
  };

  const sidebarContent = (
    <div className="flex h-full flex-col gap-5 p-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setFilter("all");
            setMobileNavOpen(false);
          }}
          className="inline-flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-foreground"
        >
          <span
            className="h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_10px_rgba(34,197,94,0.8)]"
            aria-hidden="true"
          />
          <span>Tasky Finance</span>
        </button>
        <button
          type="button"
          onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
          aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          void handleCreateTask();
          setMobileNavOpen(false);
        }}
        className="melfy-sheet-cta inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 px-3 text-xs"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Nova tarefa
      </button>

      <nav className="flex-1 space-y-5 overflow-y-auto" aria-label="Filtros do workspace">
        <div className="space-y-0.5">
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Visão rápida
          </p>
          {(
            [
              { id: "all", label: "Todas", count: tasks.length },
              { id: "today", label: "Hoje", count: summary.dueTodayCount },
              { id: "overdue", label: "Atrasadas", count: summary.overdueCount },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setFilter(item.id);
                setMobileNavOpen(false);
              }}
              className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                filter === item.id
                  ? "bg-accent text-accent-foreground"
                  : "text-foreground/80 hover:bg-accent/50"
              }`}
            >
              <span className="flex items-center gap-2">
                <Inbox className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                {item.label}
              </span>
              {item.count > 0 && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    item.id === "overdue" ? "text-rose-500" : "text-muted-foreground"
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="space-y-0.5">
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Tags financeiras
          </p>
          {(["conta", "cartao", "meta"] as FinanceTag[]).map((tag) => {
            const count = tasks.filter((t) => t.tag === tag && t.status !== "done").length;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setFilter(tag);
                  setMobileNavOpen(false);
                }}
                className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  filter === tag
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground/80 hover:bg-accent/50"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${TAG_META[tag].dotClass}`}
                    aria-hidden="true"
                  />
                  {TAG_META[tag].label}
                </span>
                {count > 0 && (
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-0.5 border-t border-border/70 pt-4">
          <button
            type="button"
            onClick={() => {
              setLedgerDrawerOpen(true);
              setMobileNavOpen(false);
            }}
            className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-2.5 text-xs font-semibold text-foreground/85 hover:bg-accent/50"
          >
            <span className="flex items-center gap-2">
              <ReceiptText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Extrato ({ledger.length})
            </span>
            <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
              {formatBRL(summary.ledgerTotal)}
            </span>
          </button>
        </div>
      </nav>

      {/* Lightweight Free-tier AI Quota Widget */}
      <div className="rounded-xl border border-border/80 bg-background/40 p-3 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-foreground">Uso da IA (Free)</span>
          <span className="font-mono text-muted-foreground tabular-nums">
            {quota.used}/{quota.limit}
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${Math.min(100, Math.round((quota.used / quota.limit) * 100))}%` }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="melfy-shell flex min-h-screen text-foreground">
      {/* Desktop Slim Sidebar */}
      <aside className="liquid-glass-bar fixed inset-y-0 left-0 z-20 hidden w-60 border-r border-border lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-[2px] lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside className="melfy-sheet-surface h-full w-64 border-r border-border">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-60">
        {/* Clean Minimal Toolbar */}
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-background/80 px-4 py-3 backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Abrir navegação"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-foreground hover:bg-accent lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <h1 className="truncate font-display text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
              {filterTitleMap[filter]}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Strict 3-view Switcher: Lista | Kanban | Calendário */}
            <div className="melfy-segmented" role="tablist" aria-label="Alternar visão">
              {(
                [
                  { id: "list", label: "Lista", icon: List },
                  { id: "kanban", label: "Kanban", icon: Columns3 },
                  { id: "calendar", label: "Calendário", icon: Calendar },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={view === item.id}
                    data-active={view === item.id}
                    onClick={() => setView(item.id)}
                    className="melfy-segmented-btn inline-flex items-center gap-1.5"
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative hidden md:block">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar..."
                aria-label="Buscar tarefas"
                className="h-9 w-44 rounded-full border border-input bg-card/80 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <button
              type="button"
              onClick={() => openAiModal("prioritize")}
              className="melfy-sheet-cta inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Assistente IA</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 sm:px-6 sm:py-6">
          {/* Compact 3-metric Summary Strip */}
          <section
            aria-label="Resumo financeiro das tarefas"
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <div className="melfy-glass-card rounded-2xl px-4 py-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">Tarefas pendentes</p>
              <p className="mt-1 font-mono text-2xl font-bold text-foreground tabular-nums">
                {summary.openCount}
              </p>
            </div>
            <div className="melfy-glass-card rounded-2xl px-4 py-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">Impacto em aberto</p>
              <p className="mt-1 font-mono text-2xl font-bold text-primary tabular-nums">
                {formatBRL(summary.openImpact)}
              </p>
            </div>
            <div className="melfy-glass-card rounded-2xl px-4 py-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">Hoje / Atrasadas</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                <span className="text-foreground">{summary.dueTodayCount}</span>
                <span className="mx-1.5 text-muted-foreground">/</span>
                <span className={summary.overdueCount > 0 ? "text-rose-500" : "text-muted-foreground"}>
                  {summary.overdueCount}
                </span>
              </p>
            </div>
          </section>

          {/* Mobile Search Field */}
          <div className="relative md:hidden">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar tarefas ou notas..."
              aria-label="Buscar tarefas"
              className="h-10 w-full rounded-xl border border-input bg-card/80 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {loading ? (
            <div className="space-y-3">
              <div className="h-12 animate-pulse rounded-xl bg-muted/50" />
              <div className="h-12 animate-pulse rounded-xl bg-muted/40" />
              <div className="h-12 animate-pulse rounded-xl bg-muted/30" />
            </div>
          ) : view === "list" ? (
            <div className="melfy-screen-enter">
              <FinanceListView
                tasks={filteredTasks}
                onSelectTask={(task) => setActiveTaskId(task.id)}
                onToggleDone={handleToggleDone}
                onQuickCreate={(title) => void handleCreateTask({ title, openDrawer: false })}
              />
            </div>
          ) : view === "kanban" ? (
            <div className="melfy-screen-enter">
              <FinanceKanbanView
                tasks={filteredTasks}
                onSelectTask={(task) => setActiveTaskId(task.id)}
                onMoveStatus={(task, nextStatus) =>
                  void handleUpdateTask(task.id, { status: nextStatus })
                }
                onCreateInStatus={(status) => void handleCreateTask({ status })}
              />
            </div>
          ) : (
            <div className="melfy-screen-enter">
              <FinanceCalendarView
                tasks={filteredTasks}
                onSelectTask={(task) => setActiveTaskId(task.id)}
                onCreateOnDate={(isoDate) => void handleCreateTask({ dueDate: isoDate })}
              />
            </div>
          )}
        </main>
      </div>

      {/* Lateral Task Drawer (Notion-enxuto properties + "/" block editor + AI breakdown) */}
      <FinanceTaskDrawer
        task={activeTask}
        onClose={() => setActiveTaskId(null)}
        onUpdate={(id, patch) => void handleUpdateTask(id, patch)}
        onDelete={(id) => void handleDeleteTask(id)}
        onRequestLedgerFromTask={(task) => openAiModal("suggest_ledger", task)}
        onQuotaChanged={refreshQuota}
      />

      {/* AI Assistant Modal (All 4 structured JSON flows + preview confirmation) */}
      <FinanceAiModal
        open={aiOpen}
        initialTab={aiInitialTab}
        targetTask={aiTargetTask}
        tasks={tasks}
        quota={quota}
        onClose={() => setAiOpen(false)}
        onQuotaChanged={refreshQuota}
        onApplyPrioritize={(orderedIds) => void handleApplyPrioritize(orderedIds)}
        onApplyNewTasks={(newItems) => void handleApplyNewTasks(newItems)}
        onApplySubtasks={(taskId, texts) => void handleApplySubtasks(taskId, texts)}
        onApplyLedgerEntry={(entry, taskId) => void handleApplyLedgerEntry(entry, taskId)}
      />

      {/* Lightweight Extrato Drawer */}
      {ledgerDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLedgerDrawerOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Extrato de lançamentos financeiros"
        >
          <aside className="melfy-sheet-surface animate-ios-sheet flex h-full w-full max-w-md flex-col border-l border-border">
            <div className="flex items-center justify-between border-b border-border/80 px-5 py-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-foreground">
                  Extrato financeiro
                </h2>
                <p className="font-mono text-xs text-primary tabular-nums">
                  Total lançado: {formatBRL(summary.ledgerTotal)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLedgerDrawerOpen(false)}
                aria-label="Fechar extrato"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {ledger.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Nenhum lançamento ainda. Conclua uma tarefa de tag <strong>Conta</strong> para lançar com IA.
                </p>
              ) : (
                ledger.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-card/70 px-3.5 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{item.description}</p>
                      <p className="mt-0.5 text-muted-foreground">
                        <span className={TAG_META[item.category].textClass}>
                          {TAG_META[item.category].label}
                        </span>
                        {" · "}
                        {formatShortDate(item.date)}
                      </p>
                      {item.note && (
                        <p className="mt-1 text-[11px] text-muted-foreground">{item.note}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="font-mono text-xs font-bold text-foreground tabular-nums">
                        {formatBRL(item.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLedger(item.id)}
                        aria-label={`Remover lançamento ${item.description}`}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
