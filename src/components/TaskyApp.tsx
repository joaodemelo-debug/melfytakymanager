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

  return (
    <div className="min-h-screen bg-background text-foreground">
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

      {/* Desktop Sidebar */}
      <aside className="liquid-glass-bar fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r lg:flex">
        <div className="flex h-14 items-center justify-between px-5">
          <button
            type="button"
            onClick={() => setActiveView("today")}
            className="font-display text-lg font-bold tracking-tight text-foreground whitespace-nowrap"
          >
            Tasky Manager
          </button>
        </div>

        <div className="px-3 pt-2">
          <button
            type="button"
            onClick={() => openNewTask()}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova tarefa
          </button>
        </div>

        <nav className="mt-4 flex-1 overflow-y-auto px-3 pb-4" aria-label="Navegação principal">
          <div className="space-y-0.5">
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
                  }}
                  className={`flex min-h-[40px] w-full items-center justify-between rounded-lg px-3 text-sm font-medium transition-colors ${
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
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

          <div className="mt-6 border-t border-sidebar-border pt-4">
            <div className="mb-2 flex items-center justify-between px-3">
              <span className="text-xs font-medium text-muted-foreground">Seus projetos</span>
              <button
                type="button"
                onClick={() => {
                  setEditingProject(null);
                  setProjectDialogOpen(true);
                }}
                aria-label="Novo projeto"
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            {projects.length === 0 ? (
              <p className="px-3 text-xs text-muted-foreground">Nenhum projeto ainda</p>
            ) : (
              <div className="space-y-0.5">
                {projects.map((proj) => {
                  const count = tasks.filter(
                    (t) => t.projectId === proj.id && t.status !== "done",
                  ).length;
                  const active = activeView === "all" && projectFilter === proj.id;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => {
                        setProjectFilter(proj.id);
                        setStatusFilter("all");
                        setActiveView("all");
                      }}
                      className={`flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-sm transition-colors ${
                        active
                          ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                      }`}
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
            )}
          </div>
        </nav>

        <div className="flex items-center justify-between gap-2 border-t border-sidebar-border px-4 py-3">
          <button
            type="button"
            onClick={() => setActiveView("settings")}
            className="min-w-0 flex-1 text-left"
          >
            <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </button>
          <button
            type="button"
            onClick={() => setThemeLocal(resolvedTheme === "dark" ? "light" : "dark")}
            aria-label={resolvedTheme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Main Layout Area */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Sticky Top Bar (compact 52px on mobile, 56px on desktop) with integrated Dynamic Island */}
        <header className="liquid-glass-bar sticky top-0 z-20 flex h-[52px] items-center justify-between gap-2 border-b px-4 lg:h-14 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="truncate font-display text-base font-semibold text-foreground lg:text-lg">
              {activeProjectName ? `Projetos / ${activeProjectName}` : viewTitle[activeView]}
            </h1>
          </div>

          {/* Integrated iOS 26 Dynamic Island (hidden here only when ringing overlay takes over) */}
          {!ringingTask && (
            <div className="hidden sm:flex sm:items-center sm:justify-center">
              <DynamicIsland
                ringingTask={null}
                nextAlarmTask={nextAlarmTask}
                onDismissAlarm={handleDismissAlarm}
                onSnoozeAlarm={handleSnoozeAlarm}
                onCompleteRinging={(t) => void handleCompleteRinging(t)}
              />
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Desktop Search */}
            <div className="relative hidden md:block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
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
                placeholder="Buscar tarefas..."
                aria-label="Buscar tarefas"
                className="h-9 w-56 rounded-lg border border-input bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:w-64"
              />
            </div>

            {/* Mobile Search Toggle */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              aria-label="Buscar"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setThemeLocal(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label={resolvedTheme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => openNewTask()}
              className="hidden min-h-[38px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nova tarefa
            </button>
          </div>
        </header>

        {/* Mobile Expandable Search Input */}
        {mobileSearchOpen && (
          <div className="border-b border-border bg-card px-4 py-2.5 md:hidden">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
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
                placeholder="Buscar tarefas, notas ou etiquetas..."
                autoFocus
                className="min-h-[44px] w-full rounded-lg border border-input bg-background pl-9 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setMobileSearchOpen(false);
                }}
                aria-label="Fechar busca"
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Content Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 lg:px-8 lg:pb-12 lg:pt-7">
          {syncError && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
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

          {dataLoading ? (
            <div className="space-y-4">
              <div className="h-20 animate-pulse rounded-2xl bg-muted/70" />
              <div className="h-14 animate-pulse rounded-xl bg-muted/60" />
              <div className="h-14 animate-pulse rounded-xl bg-muted/60" />
              <div className="h-14 animate-pulse rounded-xl bg-muted/60" />
            </div>
          ) : activeView === "today" ? (
            <div className="animate-ios-view space-y-6">
              {/* Mobile Dynamic Island compact slot (scrolls with content to keep fixed chrome <= 15%) */}
              {!ringingTask && (
                <div className="flex justify-center sm:hidden">
                  <DynamicIsland
                    ringingTask={null}
                    nextAlarmTask={nextAlarmTask}
                    onDismissAlarm={handleDismissAlarm}
                    onSnoozeAlarm={handleSnoozeAlarm}
                    onCompleteRinging={(t) => void handleCompleteRinging(t)}
                  />
                </div>
              )}

              {/* Greeting & Summary Strip */}
              <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="text-sm capitalize text-muted-foreground">
                    {formatLongDate(new Date())}
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {getGreeting()}, {firstName}
                  </h2>
                </div>
              </div>

              {/* 4-column Summary Strip */}
              <section
                aria-label="Resumo das tarefas"
                className="grid grid-cols-2 gap-3 sm:grid-cols-4"
              >
                <div className="liquid-glass rounded-2xl px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Total</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
                    {summary.total}
                  </p>
                </div>
                <div className="liquid-glass rounded-2xl px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Pendentes</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-primary tabular-nums">
                    {summary.pending}
                  </p>
                </div>
                <div className="liquid-glass rounded-2xl px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Concluídas</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {summary.done}
                  </p>
                </div>
                <div className="liquid-glass rounded-2xl px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Atrasadas</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-red-600 dark:text-red-400 tabular-nums">
                    {summary.overdue}
                  </p>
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
                      className={`flex min-h-[60px] min-w-[54px] flex-1 flex-col items-center justify-center rounded-xl border px-2 py-2 transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-accent"
                      }`}
                    >
                      <span
                        className={`text-[11px] uppercase ${
                          active ? "text-primary-foreground/85" : "text-muted-foreground"
                        }`}
                      >
                        {day.weekday}
                      </span>
                      <span className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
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
              <form onSubmit={handleQuickAdd} className="flex gap-2">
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
                  className="min-h-[48px] flex-1 rounded-xl border border-input bg-card px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <button
                  type="submit"
                  disabled={quickAdding || !quickTitle.trim()}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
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
                <section className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center">
                  <CheckCircle2
                    className="mx-auto h-10 w-10 text-muted-foreground/60"
                    aria-hidden="true"
                  />
                  <h3 className="mt-3 font-display text-base font-semibold text-foreground">
                    Sua lista está limpa
                  </h3>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                    Adicione sua primeira tarefa acima ou carregue um conjunto de exemplos para
                    explorar os projetos, o quadro e o calendário.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => openNewTask()}
                      className="min-h-[44px] rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90"
                    >
                      Criar primeira tarefa
                    </button>
                    {profile && !profile.demoSeeded && (
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={() => void handleSeedExamples()}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-card px-5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-60"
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
                      <h3 className="font-display text-sm font-semibold text-red-600 dark:text-red-400">
                        Atrasadas ({overdueTodayList.length})
                      </h3>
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
                      <h3 className="font-display text-sm font-semibold text-foreground">
                        {focusDate === todayKey
                          ? `Para hoje (${focusDayTasks.length})`
                          : `Agendadas (${focusDayTasks.length})`}
                      </h3>
                      {completedTodayList.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowCompletedToday((prev) => !prev)}
                          className="text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          {showCompletedToday ? "Ocultar" : "Mostrar"} concluídas (
                          {completedTodayList.length})
                        </button>
                      )}
                    </div>

                    {focusDayTasks.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border bg-card/40 px-4 py-6 text-center text-sm text-muted-foreground">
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
            <div className="animate-ios-view space-y-5">
              {/* Filter Bar */}
              <div className="liquid-glass flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-muted/80 p-1">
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
                      onClick={() => setStatusFilter(option.id)}
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        statusFilter === option.id
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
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
                    className="min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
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
                    className="min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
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
                    className="min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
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
                    className="min-h-[38px] rounded-xl border border-input bg-background/80 px-2.5 text-xs text-foreground"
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
                <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center">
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
            <KanbanBoard
              tasks={
                searchQuery.trim()
                  ? filteredTasks
                  : tasks
              }
              projectsById={projectsById}
              onMoveStatus={handleMoveStatus}
              onEditTask={openEditTask}
              onCreateInStatus={(status) => openNewTask({ status })}
            />
          ) : activeView === "calendar" ? (
            <CalendarView
              tasks={tasks}
              projectsById={projectsById}
              onToggleDone={handleToggleDone}
              onEditTask={openEditTask}
              onDeleteTask={handleDeleteTask}
              onCreateOnDate={(dateKey) => openNewTask({ date: dateKey })}
            />
          ) : activeView === "analytics" ? (
            <AnalyticsView tasks={tasks} profile={profile} displayName={displayName} />
          ) : activeView === "projects" ? (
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
          ) : (
            <SettingsView profile={profile} />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Thumb Navigation Bar (58px + safe area) */}
      <nav
        aria-label="Navegação inferior"
        className="liquid-glass-bar fixed bottom-0 left-0 right-0 z-30 border-t pb-safe lg:hidden"
      >
        <div className="grid h-[58px] grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => setActiveView("today")}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 ${
              activeView === "today" ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
            <span className="text-[10px] font-medium">Hoje</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setProjectFilter("all");
              setActiveView("all");
            }}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 ${
              activeView === "all" ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Inbox className="h-5 w-5" aria-hidden="true" />
            <span className="text-[10px] font-medium">Todas</span>
          </button>

          <button
            type="button"
            onClick={() => openNewTask()}
            aria-label="Nova tarefa"
            className="flex min-h-[48px] items-center justify-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView("board")}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 ${
              activeView === "board" ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Columns3 className="h-5 w-5" aria-hidden="true" />
            <span className="text-[10px] font-medium">Quadro</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 ${
              activeView === "calendar" ||
              activeView === "analytics" ||
              activeView === "projects" ||
              activeView === "settings"
                ? "text-primary"
                : "text-muted-foreground"
            }`}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span className="text-[10px] font-medium">Mais</span>
          </button>
        </div>
      </nav>

      {/* Mobile "Mais" Drawer Sheet */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-[3px] lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Menu adicional"
        >
          <div className="liquid-glass animate-ios-sheet w-full rounded-t-3xl border-t p-5 pb-safe">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-muted-foreground/30" />
            <div className="mb-4 flex items-center justify-between border-b border-border/80 pb-3">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-semibold text-foreground">
                  {displayName}
                </p>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1">
              {[
                { id: "analytics" as AppView, label: "Análises e IA", icon: BarChart3 },
                { id: "calendar" as AppView, label: "Calendário", icon: Calendar },
                { id: "projects" as AppView, label: "Projetos", icon: FolderKanban },
                { id: "settings" as AppView, label: "Configurações", icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium ${
                      activeView === item.id
                        ? "bg-accent text-foreground"
                        : "text-foreground/85 hover:bg-accent"
                    }`}
                  >
                    <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signOutUser();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-destructive hover:bg-destructive/10"
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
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
