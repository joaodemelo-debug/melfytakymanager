import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Columns3,
  FolderKanban,
  Inbox,
  Loader2,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  addDaysToKey,
  BLUEPRINT_LIMITS,
  CATEGORY_KEYS,
  CATEGORY_META,
  formatLongDate,
  getGreeting,
  getTaskTriggerDate,
  getTodayKey,
  isTaskOverdue,
  normalizeCategory,
  parseDateKey,
  PRIORITY_WEIGHT,
  PROJECT_COLORS,
  timestampToMs,
  type AppView,
  type ProjectRecord,
  type TaskCategory,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
} from "@/lib/tasky-types";
import {
  clearCompletedTasks,
  createProject,
  createTask,
  deleteProjectAndUnlinkTasks,
  deleteTask,
  seedSampleWorkspace,
  updateProject,
  updateTask,
  updateTaskStatus,
  type ProjectInput,
  type TaskInput,
} from "@/lib/tasky-data";
import { playAlarmSound, showTaskNotification, stopActiveAlarm } from "@/lib/alarm-engine";
import { useFirebase } from "./FirebaseProvider";
import { AuthScreen } from "./AuthScreen";
import { TaskRow } from "./TaskRow";
import { TaskEditorSheet } from "./TaskEditorSheet";
import { ProjectEditorDialog } from "./ProjectEditorDialog";
import { KanbanBoard } from "./KanbanBoard";
import { CalendarView } from "./CalendarView";
import { AnalyticsView } from "./AnalyticsView";
import { ProjectsView } from "./ProjectsView";
import { SettingsView } from "./SettingsView";
import { DynamicIsland } from "./DynamicIsland";
import { TaskCardDeck } from "./TaskCardDeck";

type StatusFilter = "all" | "pending" | TaskStatus;
type PriorityFilter = "all" | TaskPriority;
type CategoryFilter = "all" | TaskCategory;
type SortMode = "dueDate" | "priority" | "recent";

export function TaskyApp() {
  const {
    authReady,
    dataLoading,
    user,
    profile,
    projects,
    tasks,
    resolvedTheme,
    setThemeLocal,
    signOutUser,
    syncError,
    clearSyncError,
  } = useFirebase();

  const [activeView, setActiveView] = useState<AppView>("today");
  const appliedDefaultViewRef = useRef(false);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [sortMode, setSortMode] = useState<SortMode>("dueDate");
  const [showCompletedToday, setShowCompletedToday] = useState(false);

  // Real-time Alarm & Dynamic Island state
  const [ringingTask, setRingingTask] = useState<TaskRecord | null>(null);
  const firedAlarmKeysRef = useRef<Set<string>>(new Set());
  const snoozedUntilMapRef = useRef<Map<string, number>>(new Map());

  // Quick-add input on Hoje view
  const [quickTitle, setQuickTitle] = useState("");
  const [quickAdding, setQuickAdding] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Mobile drawers & search
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  // Task Editor modal/sheet state
  const [taskSheetOpen, setTaskSheetOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [draftDefaultDate, setDraftDefaultDate] = useState("");
  const [draftDefaultProject, setDraftDefaultProject] = useState("");
  const [draftDefaultStatus, setDraftDefaultStatus] = useState<TaskStatus>("todo");

  // Project Editor modal state
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRecord | null>(null);

  // Selected date in Today horizontal strip (mobile quick focus)
  const todayKey = getTodayKey();
  const [focusDate, setFocusDate] = useState(todayKey);

  useEffect(() => {
    if (profile && !appliedDefaultViewRef.current) {
      appliedDefaultViewRef.current = true;
      setActiveView(profile.defaultView);
    }
  }, [profile]);

  const alarmSound = profile?.alarmSound ?? "chime";
  const remindersEnabled = profile?.remindersEnabled ?? true;

  // Cleanup looping alarm on unmount
  useEffect(() => {
    return () => {
      stopActiveAlarm();
    };
  }, []);

  // Real-time alarm scheduler (checks every 15s for open tasks with alarmEnabled)
  useEffect(() => {
    if (!user || !remindersEnabled) return;

    const checkAlarms = () => {
      const nowMs = Date.now();
      for (const task of tasks) {
        if (task.status === "done" || !task.alarmEnabled || !task.dueDate || !task.dueTime) {
          continue;
        }
        const snoozedMs = snoozedUntilMapRef.current.get(task.id);
        const triggerAt = snoozedMs ? new Date(snoozedMs) : getTaskTriggerDate(task);
        if (!triggerAt) continue;

        const triggerKey = `${task.id}:${triggerAt.getTime()}`;
        if (firedAlarmKeysRef.current.has(triggerKey)) continue;

        const diff = nowMs - triggerAt.getTime();
        if (diff >= 0 && diff <= 120_000) {
          firedAlarmKeysRef.current.add(triggerKey);
          snoozedUntilMapRef.current.delete(task.id);
          setRingingTask(task);
          playAlarmSound(alarmSound, true);
          void showTaskNotification(
            `Alarme: ${task.title}`,
            `Horário: ${task.dueTime} · ${CATEGORY_META[normalizeCategory(task.category)].label}`,
          );
          break;
        }
      }
    };

    checkAlarms();
    const intervalId = window.setInterval(checkAlarms, 15_000);
    return () => window.clearInterval(intervalId);
  }, [user, tasks, alarmSound, remindersEnabled]);

  const nextAlarmTask = useMemo(() => {
    const nowMs = Date.now();
    let best: { task: TaskRecord; triggerAt: Date } | null = null;
    for (const task of tasks) {
      if (task.status === "done" || !task.alarmEnabled || !task.dueDate || !task.dueTime) continue;
      const triggerAt = getTaskTriggerDate(task);
      if (!triggerAt || triggerAt.getTime() <= nowMs) continue;
      if (!best || triggerAt.getTime() < best.triggerAt.getTime()) {
        best = { task, triggerAt };
      }
    }
    return best;
  }, [tasks]);

  const projectsById = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    for (const p of projects) {
      map.set(p.id, p);
    }
    return map;
  }, [projects]);

  const summary = useMemo(() => {
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === "done").length;
    const pending = total - done;
    const overdue = tasks.filter((t) => isTaskOverdue(t)).length;
    return { total, done, pending, overdue };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tasks.filter((task) => {
      if (statusFilter === "pending" && task.status === "done") return false;
      if (statusFilter !== "all" && statusFilter !== "pending" && task.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== "all" && task.priority !== priorityFilter) return false;
      if (categoryFilter !== "all" && normalizeCategory(task.category) !== categoryFilter) {
        return false;
      }
      if (projectFilter !== "all") {
        if (projectFilter === "none" && task.projectId !== "") return false;
        if (projectFilter !== "none" && task.projectId !== projectFilter) return false;
      }
      if (q) {
        const project = task.projectId ? projectsById.get(task.projectId) : undefined;
        const catLabel = CATEGORY_META[normalizeCategory(task.category)].label;
        const haystack = [task.title, task.notes, project?.name ?? "", catLabel, ...task.tags]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === "priority") {
        const diff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        if (diff !== 0) return diff;
        return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
      }
      if (sortMode === "recent") {
        return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
      }
      // dueDate ascending (tasks without dueDate last)
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    });

    return list;
  }, [
    tasks,
    searchQuery,
    statusFilter,
    priorityFilter,
    categoryFilter,
    projectFilter,
    sortMode,
    projectsById,
  ]);

  const weekStrip = useMemo(() => {
    const start = addDaysToKey(todayKey, -1);
    return Array.from({ length: 7 }, (_, i) => {
      const key = addDaysToKey(start, i);
      const parsed = parseDateKey(key) ?? new Date();
      const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
        .format(parsed)
        .replace(".", "")
        .slice(0, 3);
      return { key, weekday, dayNum: parsed.getDate() };
    });
  }, [todayKey]);

  const overdueTodayList = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== "done" && t.dueDate !== "" && t.dueDate < todayKey)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [tasks, todayKey],
  );

  const focusDayTasks = useMemo(
    () =>
      tasks
        .filter((t) => {
          if (focusDate === todayKey) {
            return (t.dueDate === todayKey || t.dueDate === "") && t.status !== "done";
          }
          return t.dueDate === focusDate && t.status !== "done";
        })
        .sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]),
    [tasks, focusDate, todayKey],
  );

  const completedTodayList = useMemo(
    () =>
      tasks.filter(
        (t) => t.status === "done" && (t.dueDate === focusDate || (focusDate === todayKey && t.dueDate === "")),
      ),
    [tasks, focusDate, todayKey],
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm">Carregando Tasky Manager...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const displayName = profile?.displayName ?? user.displayName ?? "Usuário";
  const firstName = displayName.split(" ")[0] ?? displayName;
  const defaultPriority: TaskPriority = profile?.defaultPriority ?? "medium";

  const openNewTask = (options?: { date?: string; projectId?: string; status?: TaskStatus }) => {
    setEditingTask(null);
    setDraftDefaultDate(options?.date ?? (activeView === "today" ? focusDate : ""));
    setDraftDefaultProject(
      options?.projectId ?? (activeView === "all" && projectFilter !== "all" && projectFilter !== "none" ? projectFilter : ""),
    );
    setDraftDefaultStatus(options?.status ?? "todo");
    setTaskSheetOpen(true);
  };

  const openEditTask = (task: TaskRecord) => {
    setEditingTask(task);
    setTaskSheetOpen(true);
  };

  const handleQuickAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = quickTitle.trim();
    if (!clean) return;
    setQuickAdding(true);
    try {
      await createTask({
        title: clean.slice(0, BLUEPRINT_LIMITS.TASK_TITLE_MAX),
        notes: "",
        status: "todo",
        priority: defaultPriority,
        category: "pessoal",
        dueDate: focusDate,
        dueTime: "",
        alarmEnabled: false,
        alarmMinutesBefore: 0,
        projectId: "",
        tags: [],
        subtasks: [],
      });
      setQuickTitle("");
      toast.success("Tarefa adicionada.");
    } catch {
      toast.error("Não foi possível adicionar a tarefa.");
    } finally {
      setQuickAdding(false);
    }
  };

  const handleDismissAlarm = () => {
    stopActiveAlarm();
    setRingingTask(null);
  };

  const handleSnoozeAlarm = (task: TaskRecord) => {
    stopActiveAlarm();
    const snoozeTarget = Date.now() + 5 * 60 * 1000;
    snoozedUntilMapRef.current.set(task.id, snoozeTarget);
    setRingingTask(null);
    toast.success("Alarme adiado por 5 minutos.");
  };

  const handleCompleteRinging = async (task: TaskRecord) => {
    stopActiveAlarm();
    setRingingTask(null);
    try {
      await updateTaskStatus(task.id, "done");
      toast.success("Tarefa concluída!");
    } catch {
      toast.error("Erro ao concluir tarefa.");
    }
  };

  const handleSaveTask = async (input: TaskInput, editingId: string | null) => {
    if (editingId) {
      await updateTask(editingId, input);
      toast.success("Tarefa atualizada.");
    } else {
      await createTask(input);
      toast.success("Tarefa criada.");
    }
  };

  const handleToggleDone = async (task: TaskRecord) => {
    const nextStatus: TaskStatus = task.status === "done" ? "todo" : "done";
    try {
      await updateTaskStatus(task.id, nextStatus);
      toast.success(nextStatus === "done" ? "Tarefa concluída." : "Tarefa reaberta.");
    } catch {
      toast.error("Erro ao atualizar status.");
    }
  };

  const handleMoveStatus = async (task: TaskRecord, status: TaskStatus) => {
    try {
      await updateTaskStatus(task.id, status);
    } catch {
      toast.error("Não foi possível mover a tarefa.");
    }
  };

  const handleDeleteTask = async (task: TaskRecord) => {
    try {
      await deleteTask(task.id);
      toast.success("Tarefa excluída.");
    } catch {
      toast.error("Não foi possível excluir a tarefa.");
    }
  };

  const handleDeleteTaskById = async (taskId: string) => {
    await deleteTask(taskId);
    toast.success("Tarefa excluída.");
  };

  const handleSaveProject = async (input: ProjectInput, editingId: string | null) => {
    if (editingId) {
      await updateProject(editingId, input);
      toast.success("Projeto atualizado.");
    } else {
      await createProject(input);
      toast.success("Projeto criado.");
    }
  };

  const handleDeleteProject = async (project: ProjectRecord) => {
    const linked = tasks.filter((t) => t.projectId === project.id);
    await deleteProjectAndUnlinkTasks(project.id, linked);
    if (projectFilter === project.id) setProjectFilter("all");
    toast.success("Projeto excluído.");
  };

  const handleClearCompleted = async () => {
    const doneTasks = tasks.filter((t) => t.status === "done");
    if (doneTasks.length === 0) return;
    try {
      await clearCompletedTasks(doneTasks);
      toast.success(`${doneTasks.length} tarefas concluídas removidas.`);
    } catch {
      toast.error("Não foi possível limpar tarefas concluídas.");
    }
  };

  const handleSeedExamples = async () => {
    setSeeding(true);
    try {
      await seedSampleWorkspace();
      toast.success("Exemplos carregados.");
    } catch {
      toast.error("Não foi possível carregar exemplos.");
    } finally {
      setSeeding(false);
    }
  };

  const navItems: Array<{ id: AppView; label: string; icon: typeof CalendarDays; count?: number }> = [
    { id: "today", label: "Hoje", icon: CalendarDays, count: focusDayTasks.length + overdueTodayList.length },
    { id: "all", label: "Todas", icon: Inbox, count: summary.pending },
    { id: "board", label: "Quadro", icon: Columns3 },
    { id: "calendar", label: "Calendário", icon: Calendar },
    { id: "analytics", label: "Análises", icon: BarChart3 },
    { id: "projects", label: "Projetos", icon: FolderKanban, count: projects.length },
    { id: "settings", label: "Configurações", icon: Settings },
  ];

  const viewTitle: Record<AppView, string> = {
    today: "Hoje",
    all: "Todas as tarefas",
    board: "Quadro Kanban",
    calendar: "Calendário",
    analytics: "Análises e IA",
    projects: "Projetos",
    settings: "Configurações",
  };

  const activeProjectName =
    activeView === "all" && projectFilter !== "all" && projectFilter !== "none"
      ? projectsById.get(projectFilter)?.name
      : undefined;

  const desktopNavItems: Array<{ id: AppView; label: string; icon: typeof CalendarDays }> = [
    { id: "today", label: "Hoje", icon: CalendarDays },
    { id: "all", label: "Todas", icon: Inbox },
    { id: "board", label: "Quadro", icon: Columns3 },
    { id: "calendar", label: "Agenda", icon: Calendar },
    { id: "analytics", label: "Análises", icon: BarChart3 },
    { id: "projects", label: "Projetos", icon: FolderKanban },
  ];

  return (
    <div className="melfy-shell text-foreground">
      {/* Floating Ringing Alarm Dynamic Island Priority Banner */}
      {ringingTask && (
        <div className="fixed left-1/2 top-3 z-50 w-[calc(100%-24px)] max-w-sm -translate-x-1/2">
          <DynamicIsland
            ringingTask={ringingTask}
            nextAlarmTask={nextAlarmTask}
            onDismissAlarm={handleDismissAlarm}
            onSnoozeAlarm={handleSnoozeAlarm}
            onCompleteRinging={(t) => void handleCompleteRinging(t)}
          />
        </div>
      )}

      {/* Floating Transparent Melfy Top Bar */}
      <header className="melfy-topbar">
        <div className="melfy-topbar-inner">
          <button
            type="button"
            onClick={() => setActiveView("today")}
            className="melfy-top-logo inline-flex min-h-[40px] items-center gap-2 font-display text-lg font-extrabold tracking-tight text-foreground whitespace-nowrap shrink-0"
          >
            <span
              className="h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_12px_rgba(34,197,94,0.85)]"
              aria-hidden="true"
            />
            <span>Tasky</span>
          </button>

          {/* Compact Pomodoro / Next Alarm Dynamic Island on desktop */}
          {!ringingTask && (
            <div className="hidden xl:flex xl:items-center xl:justify-center">
              <DynamicIsland
                ringingTask={null}
                nextAlarmTask={nextAlarmTask}
                onDismissAlarm={handleDismissAlarm}
                onSnoozeAlarm={handleSnoozeAlarm}
                onCompleteRinging={(t) => void handleCompleteRinging(t)}
              />
            </div>
          )}

          {/* Glass Pill Controls & Desktop Nav */}
          <nav className="melfy-top-pill shrink-0" aria-label="Navegação superior">
            <div className="hidden items-center gap-0.5 lg:flex">
              {desktopNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-active={active}
                    onClick={() => {
                      setActiveView(item.id);
                      if (item.id === "all") setProjectFilter("all");
                    }}
                    className="melfy-top-pill-btn"
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
            </div>

            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              aria-label="Buscar tarefas"
              data-active={mobileSearchOpen}
              className="melfy-top-pill-btn min-w-[38px] px-2"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setThemeLocal(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label={resolvedTheme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
              className="melfy-top-pill-btn min-w-[38px] px-2"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu e configurações"
              data-active={activeView === "settings"}
              className="melfy-top-pill-btn min-w-[38px] px-2"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
          </nav>
        </div>
      </header>

      {/* Expandable Floating Search Bar */}
      {mobileSearchOpen && (
        <div className="fixed inset-x-0 top-[4.65rem] z-30 px-4">
          <div className="melfy-glass-card mx-auto max-w-xl rounded-2xl p-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeView !== "all" && activeView !== "board" && e.target.value.trim()) {
                    setActiveView("all");
                  }
                }}
                placeholder="Buscar tarefas, notas, projetos ou etiquetas..."
                autoFocus
                className="min-h-[44px] w-full rounded-xl border border-input bg-background/80 pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setMobileSearchOpen(false);
                }}
                aria-label="Fechar busca"
                className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="melfy-container">
        {syncError && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <span>Não foi possível sincronizar todas as alterações. Tente novamente em instantes.</span>
            <button
              type="button"
              onClick={clearSyncError}
              className="text-xs font-semibold underline"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Section Header for secondary views */}
        {activeView !== "today" && !dataLoading && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              {activeProjectName ? `Projetos / ${activeProjectName}` : viewTitle[activeView]}
            </h1>
            {(activeView === "all" || activeView === "board" || activeView === "calendar") && (
              <button
                type="button"
                onClick={() => openNewTask()}
                className="melfy-sheet-cta inline-flex min-h-[42px] items-center gap-1.5 px-4 text-sm whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nova tarefa
              </button>
            )}
          </div>
        )}

        {dataLoading ? (
          <div className="space-y-4">
            <div className="h-52 animate-pulse rounded-3xl bg-muted/60" />
            <div className="h-24 animate-pulse rounded-2xl bg-muted/50" />
            <div className="h-16 animate-pulse rounded-2xl bg-muted/40" />
            <div className="h-16 animate-pulse rounded-2xl bg-muted/40" />
          </div>
        ) : activeView === "today" ? (
          <div className="melfy-screen-enter space-y-6">
            {/* Greeting Header + Dynamic Island slot on mobile/tablet */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-medium capitalize text-muted-foreground sm:text-sm">
                  {formatLongDate(new Date())}
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                  {getGreeting()}, {firstName}
                </h1>
              </div>

              {!ringingTask && (
                <div className="flex justify-center sm:justify-end xl:hidden">
                  <DynamicIsland
                    ringingTask={null}
                    nextAlarmTask={nextAlarmTask}
                    onDismissAlarm={handleDismissAlarm}
                    onSnoozeAlarm={handleSnoozeAlarm}
                    onCompleteRinging={(t) => void handleCompleteRinging(t)}
                  />
                </div>
              )}
            </div>

            {/* Hero Section: Swipeable Grass-Green Card Deck + 4-Button Quick Action Tray */}
            <section
              aria-label="Painel rápido de foco"
              className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center"
            >
              <div className="lg:col-span-6">
                <TaskCardDeck
                  tasks={tasks}
                  projects={projects}
                  overdueCount={summary.overdue}
                  nextAlarmTask={nextAlarmTask}
                  onOpenNewTask={() => openNewTask()}
                  onOpenAnalytics={() => setActiveView("analytics")}
                  onOpenProjects={() => setActiveView("projects")}
                />
              </div>

              <div className="space-y-4 lg:col-span-6">
                {/* 4-Button Melfy Action Tray adapted for Task Management */}
                <div className="melfy-action-tray" aria-label="Atalhos rápidos">
                  <button
                    type="button"
                    onClick={() => {
                      setProjectFilter("all");
                      setActiveView("all");
                    }}
                    className="melfy-action-item"
                  >
                    <span className="melfy-action-circle">
                      <Inbox className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>Todas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveView("analytics")}
                    className="melfy-action-item"
                  >
                    <span className="melfy-action-circle melfy-action-circle--grass">
                      <BarChart3 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>Análises</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveView("calendar")}
                    className="melfy-action-item"
                  >
                    <span className="melfy-action-circle">
                      <Calendar className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>Agenda</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveView("board")}
                    className="melfy-action-item"
                  >
                    <span className="melfy-action-circle">
                      <Columns3 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>Quadro</span>
                  </button>
                </div>

                {/* 4-column Summary Metrics */}
                <div
                  aria-label="Resumo das tarefas"
                  className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                >
                  <div className="melfy-glass-card rounded-2xl px-3.5 py-3">
                    <p className="text-[11px] font-medium text-muted-foreground">Total</p>
                    <p className="mt-1 font-mono text-xl font-bold text-foreground tabular-nums">
                      {summary.total}
                    </p>
                  </div>
                  <div className="melfy-glass-card rounded-2xl px-3.5 py-3">
                    <p className="text-[11px] font-medium text-muted-foreground">Pendentes</p>
                    <p className="mt-1 font-mono text-xl font-bold text-primary tabular-nums">
                      {summary.pending}
                    </p>
                  </div>
                  <div className="melfy-glass-card rounded-2xl px-3.5 py-3">
                    <p className="text-[11px] font-medium text-muted-foreground">Concluídas</p>
                    <p className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {summary.done}
                    </p>
                  </div>
                  <div className="melfy-glass-card rounded-2xl px-3.5 py-3">
                    <p className="text-[11px] font-medium text-muted-foreground">Atrasadas</p>
                    <p className="mt-1 font-mono text-xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                      {summary.overdue}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Horizontal Week Date Scroller (Thumb friendly) */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {weekStrip.map((day) => {
                const active = focusDate === day.key;
                const count = tasks.filter(
                  (t) => t.status !== "done" && t.dueDate === day.key,
                ).length;
                return (
                  <button
                    key={day.key}
                    type="button"
                    onClick={() => setFocusDate(day.key)}
                    className={`flex min-h-[62px] min-w-[54px] flex-1 flex-col items-center justify-center rounded-2xl border px-2 py-2 transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? "border-white/35 bg-primary text-primary-foreground shadow-[0_10px_24px_-8px_rgba(34,197,94,0.65)]"
                        : "border-border bg-card/70 text-foreground backdrop-blur-md hover:border-primary/40 hover:bg-accent"
                    }`}
                  >
                    <span
                      className={`text-[11px] font-semibold uppercase ${
                        active ? "text-primary-foreground/85" : "text-muted-foreground"
                      }`}
                    >
                      {day.weekday}
                    </span>
                    <span className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                      {day.dayNum}
                    </span>
                    {count > 0 && (
                      <span
                        className={`mt-0.5 font-mono text-[10px] leading-none tabular-nums ${
                          active ? "text-primary-foreground/90" : "text-muted-foreground"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Quick Inline Add Bar */}
            <form onSubmit={handleQuickAdd} className="flex gap-2.5">
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.TASK_TITLE_MAX}
                placeholder={
                  focusDate === todayKey
                    ? "Adicionar tarefa para hoje..."
                    : "Adicionar tarefa para o dia selecionado..."
                }
                aria-label="Adicionar tarefa rápida"
                className="min-h-[48px] flex-1 rounded-2xl border border-input bg-card/85 px-4 text-sm text-foreground backdrop-blur-md placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="submit"
                disabled={quickAdding || !quickTitle.trim()}
                className="melfy-sheet-cta inline-flex min-h-[48px] items-center gap-1.5 px-5 text-sm whitespace-nowrap shrink-0"
              >
                {quickAdding ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Adicionar</span>
              </button>
            </form>

            {/* Empty state with guarded sample seeding CTA */}
            {tasks.length === 0 ? (
              <section className="melfy-glass-card rounded-3xl border border-dashed border-border p-10 text-center">
                <CheckCircle2
                  className="mx-auto h-10 w-10 text-primary/70"
                  aria-hidden="true"
                />
                <h2 className="mt-3 font-display text-base font-bold text-foreground">
                  Sua lista está limpa
                </h2>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                  Adicione sua primeira tarefa acima ou carregue um conjunto de exemplos para
                  explorar os projetos, o quadro e o calendário.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openNewTask()}
                    className="melfy-sheet-cta min-h-[44px] px-5 text-sm"
                  >
                    Criar primeira tarefa
                  </button>
                  {profile && !profile.demoSeeded && (
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={() => void handleSeedExamples()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-border bg-card/80 px-5 text-sm font-semibold text-foreground hover:bg-accent disabled:opacity-60"
                    >
                      {seeding && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      Carregar exemplos
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <div className="space-y-6">
                {overdueTodayList.length > 0 && focusDate === todayKey && (
                  <section className="space-y-2.5">
                    <h2 className="font-display text-sm font-bold text-rose-600 dark:text-rose-400">
                      Atrasadas ({overdueTodayList.length})
                    </h2>
                    <div className="space-y-2">
                      {overdueTodayList.map((task) => (
                        <TaskRow
                          key={task.id}
                          task={task}
                          project={task.projectId ? projectsById.get(task.projectId) : undefined}
                          onToggleDone={handleToggleDone}
                          onEdit={openEditTask}
                          onDelete={handleDeleteTask}
                        />
                      ))}
                    </div>
                  </section>
                )}

                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-foreground">
                      {focusDate === todayKey
                        ? `Para hoje (${focusDayTasks.length})`
                        : `Agendadas (${focusDayTasks.length})`}
                    </h2>
                    {completedTodayList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowCompletedToday((prev) => !prev)}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        {showCompletedToday ? "Ocultar" : "Mostrar"} concluídas (
                        {completedTodayList.length})
                      </button>
                    )}
                  </div>

                  {focusDayTasks.length === 0 ? (
                    <div className="melfy-glass-card rounded-2xl border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                      Nenhuma tarefa pendente para este dia.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {focusDayTasks.map((task) => (
                        <TaskRow
                          key={task.id}
                          task={task}
                          project={task.projectId ? projectsById.get(task.projectId) : undefined}
                          onToggleDone={handleToggleDone}
                          onEdit={openEditTask}
                          onDelete={handleDeleteTask}
                        />
                      ))}
                    </div>
                  )}

                  {showCompletedToday && completedTodayList.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-border pt-3">
                      {completedTodayList.map((task) => (
                        <TaskRow
                          key={task.id}
                          task={task}
                          project={task.projectId ? projectsById.get(task.projectId) : undefined}
                          onToggleDone={handleToggleDone}
                          onEdit={openEditTask}
                          onDelete={handleDeleteTask}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        ) : activeView === "all" ? (
          <div className="melfy-screen-enter space-y-5">
            {/* Filter Bar */}
            <div className="liquid-glass flex flex-col gap-3 rounded-3xl p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="melfy-segmented flex-wrap">
                {(
                  [
                    { id: "all", label: "Todas" },
                    { id: "pending", label: "Pendentes" },
                    { id: "in_progress", label: "Progresso" },
                    { id: "done", label: "Concluídas" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    data-active={statusFilter === option.id}
                    onClick={() => setStatusFilter(option.id)}
                    className="melfy-segmented-btn"
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar por categoria"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
                  className="melfy-select min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
                >
                  <option value="all">Categoria: Todas</option>
                  {CATEGORY_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {CATEGORY_META[key].label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por prioridade"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as PriorityFilter)}
                  className="melfy-select min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
                >
                  <option value="all">Prioridade: Todas</option>
                  <option value="high">Alta</option>
                  <option value="medium">Média</option>
                  <option value="low">Baixa</option>
                </select>

                <select
                  aria-label="Filtrar por projeto"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="melfy-select min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
                >
                  <option value="all">Projeto: Todos</option>
                  <option value="none">Sem projeto</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Ordenar tarefas"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="melfy-select min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
                >
                  <option value="dueDate">Ordenar: Prazo</option>
                  <option value="priority">Ordenar: Prioridade</option>
                  <option value="recent">Ordenar: Recentes</option>
                </select>

                {summary.done > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearCompleted()}
                    className="spring-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Limpar concluídas
                  </button>
                )}
              </div>
            </div>

            {filteredTasks.length === 0 ? (
              <div className="melfy-glass-card rounded-3xl border-dashed p-10 text-center">
                <p className="font-display text-base font-semibold text-foreground">
                  Nenhuma tarefa encontrada
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Ajuste os filtros ou crie uma nova tarefa.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    project={task.projectId ? projectsById.get(task.projectId) : undefined}
                    onToggleDone={handleToggleDone}
                    onEdit={openEditTask}
                    onDelete={handleDeleteTask}
                  />
                ))}
              </div>
            )}
          </div>
        ) : activeView === "board" ? (
          <div className="melfy-screen-enter">
            <KanbanBoard
              tasks={searchQuery.trim() ? filteredTasks : tasks}
              projectsById={projectsById}
              onMoveStatus={handleMoveStatus}
              onEditTask={openEditTask}
              onCreateInStatus={(status) => openNewTask({ status })}
            />
          </div>
        ) : activeView === "calendar" ? (
          <div className="melfy-screen-enter">
            <CalendarView
              tasks={tasks}
              projectsById={projectsById}
              onToggleDone={handleToggleDone}
              onEditTask={openEditTask}
              onDeleteTask={handleDeleteTask}
              onCreateOnDate={(dateKey) => openNewTask({ date: dateKey })}
            />
          </div>
        ) : activeView === "analytics" ? (
          <div className="melfy-screen-enter">
            <AnalyticsView tasks={tasks} profile={profile} displayName={displayName} />
          </div>
        ) : activeView === "projects" ? (
          <div className="melfy-screen-enter">
            <ProjectsView
              projects={projects}
              tasks={tasks}
              onCreateProject={() => {
                setEditingProject(null);
                setProjectDialogOpen(true);
              }}
              onEditProject={(proj) => {
                setEditingProject(proj);
                setProjectDialogOpen(true);
              }}
              onOpenProjectTasks={(projectId) => {
                setProjectFilter(projectId);
                setStatusFilter("all");
                setActiveView("all");
              }}
            />
          </div>
        ) : (
          <div className="melfy-screen-enter">
            <SettingsView profile={profile} />
          </div>
        )}
      </main>

      {/* Bottom Floating 3-Button Melfy Dynamic Island (Hoje | + | Análises) */}
      <nav aria-label="Navegação rápida inferior" className="melfy-dynamic-island">
        <button
          type="button"
          data-active={activeView === "today"}
          onClick={() => setActiveView("today")}
          className="melfy-island-tab"
        >
          <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Hoje</span>
        </button>

        <button
          type="button"
          onClick={() => openNewTask()}
          aria-label="Criar nova tarefa"
          className="melfy-island-center-btn"
        >
          <Plus className="h-6 w-6 stroke-[2.5]" aria-hidden="true" />
        </button>

        <button
          type="button"
          data-active={activeView === "analytics"}
          onClick={() => setActiveView("analytics")}
          className="melfy-island-tab"
        >
          <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Análises</span>
        </button>
      </nav>

      {/* Menu & Configurações Glass Drawer (Mobile + Desktop) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[4px] sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Menu do Tasky Manager"
        >
          <div className="melfy-sheet-surface animate-ios-sheet max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl p-5 pb-safe sm:max-w-md sm:rounded-3xl">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-muted-foreground/30 sm:hidden" />
            <div className="mb-4 flex items-center justify-between border-b border-border/80 pb-3">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-foreground">
                  {displayName}
                </p>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      if (item.id === "all") setProjectFilter("all");
                      setMobileMenuOpen(false);
                    }}
                    className={`flex min-h-[46px] w-full items-center justify-between rounded-xl px-3 text-sm font-semibold transition-colors ${
                      active
                        ? "bg-accent text-accent-foreground"
                        : "text-foreground/85 hover:bg-accent/60"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4.5 w-4.5 text-primary" aria-hidden="true" />
                      {item.label}
                    </span>
                    {item.count !== undefined && item.count > 0 && (
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {projects.length > 0 && (
              <div className="mt-4 border-t border-border/80 pt-3">
                <p className="mb-2 px-3 text-xs font-semibold text-muted-foreground">
                  Atalhos de projetos
                </p>
                <div className="space-y-1">
                  {projects.map((proj) => {
                    const count = tasks.filter(
                      (t) => t.projectId === proj.id && t.status !== "done",
                    ).length;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => {
                          setProjectFilter(proj.id);
                          setStatusFilter("all");
                          setActiveView("all");
                          setMobileMenuOpen(false);
                        }}
                        className="flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 text-sm text-foreground/85 hover:bg-accent/60"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${PROJECT_COLORS[proj.color].dot}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{proj.name}</span>
                        </span>
                        {count > 0 && (
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 border-t border-border/80 pt-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signOutUser();
                }}
                className="flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-destructive hover:bg-destructive/10"
              >
                <LogOut className="h-4.5 w-4.5" aria-hidden="true" />
                Sair da conta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Adaptive Task Editor */}
      <TaskEditorSheet
        open={taskSheetOpen}
        onOpenChange={setTaskSheetOpen}
        editingTask={editingTask}
        projects={projects}
        defaultPriority={defaultPriority}
        defaultDate={draftDefaultDate}
        defaultProjectId={draftDefaultProject}
        defaultStatus={draftDefaultStatus}
        alarmSound={alarmSound}
        onSave={handleSaveTask}
        onDelete={handleDeleteTaskById}
      />

      {/* Adaptive Project Editor */}
      <ProjectEditorDialog
        open={projectDialogOpen}
        onOpenChange={setProjectDialogOpen}
        editingProject={editingProject}
        onSave={handleSaveProject}
        onDelete={handleDeleteProject}
      />
    </div>
  );
}
