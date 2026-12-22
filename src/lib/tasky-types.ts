export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high";
export type TaskCategory =
  | "trabalho"
  | "pessoal"
  | "saude"
  | "estudos"
  | "financas"
  | "casa"
  | "outro";
export type AlarmSound = "chime" | "bell" | "pulse";
export type ThemePreference = "light" | "dark" | "system";
export type AppView = "today" | "all" | "board" | "calendar" | "analytics" | "projects" | "settings";
export type DefaultLandingView = "today" | "all" | "board" | "calendar" | "analytics";
export type ProjectColor = "blue" | "emerald" | "amber" | "rose" | "violet" | "slate";

export interface SubtaskItem {
  id: string;
  title: string;
  done: boolean;
}

export interface TimestampLike {
  toDate?: () => Date;
  seconds?: number;
}

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  theme: ThemePreference;
  defaultPriority: TaskPriority;
  defaultView: DefaultLandingView;
  whatsappPhone?: string;
  alarmSound?: AlarmSound;
  remindersEnabled?: boolean;
  demoSeeded: boolean;
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  color: ProjectColor;
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

export interface TaskRecord {
  id: string;
  ownerId: string;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  category?: TaskCategory;
  dueDate: string; // '' or YYYY-MM-DD
  dueTime: string; // '' or HH:mm
  alarmEnabled?: boolean;
  alarmMinutesBefore?: number;
  calendarEventId?: string;
  projectId: string; // '' or valid project doc ID
  tags: string[];
  subtasks: SubtaskItem[];
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  DISPLAY_NAME_MAX: 80,
  EMAIL_MAX: 160,
  WHATSAPP_MAX: 24,
  PROJECT_NAME_MAX: 60,
  PROJECT_DESC_MAX: 240,
  TASK_TITLE_MAX: 140,
  TASK_NOTES_MAX: 1200,
  TAG_MAX: 24,
  TAGS_COUNT_MAX: 6,
  SUBTASK_TITLE_MAX: 120,
  SUBTASKS_COUNT_MAX: 12,
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
  DATE_PATTERN: /^$|^\d{4}-\d{2}-\d{2}$/,
  TIME_PATTERN: /^$|^\d{2}:\d{2}$/,
  PHONE_PATTERN: /^$|^\+?[0-9\s\-()]{6,24}$/,
} as const;

export const ALLOWED_ALARM_OFFSETS = [0, 5, 10, 15, 30, 60] as const;

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "A fazer",
  in_progress: "Em progresso",
  done: "Concluída",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "Alta",
  medium: "Média",
  low: "Baixa",
};

export const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

export const CATEGORY_META: Record<
  TaskCategory,
  { label: string; colorHex: string; textClass: string }
> = {
  trabalho: {
    label: "Trabalho",
    colorHex: "#2563EB",
    textClass: "text-blue-700 dark:text-blue-300",
  },
  pessoal: {
    label: "Pessoal",
    colorHex: "#16A34A",
    textClass: "text-emerald-700 dark:text-emerald-300",
  },
  saude: {
    label: "Saúde",
    colorHex: "#E11D48",
    textClass: "text-rose-700 dark:text-rose-300",
  },
  estudos: {
    label: "Estudos",
    colorHex: "#7C3AED",
    textClass: "text-violet-700 dark:text-violet-300",
  },
  financas: {
    label: "Finanças",
    colorHex: "#D97706",
    textClass: "text-amber-700 dark:text-amber-300",
  },
  casa: {
    label: "Casa",
    colorHex: "#0891B2",
    textClass: "text-cyan-700 dark:text-cyan-300",
  },
  outro: {
    label: "Outro",
    colorHex: "#64748B",
    textClass: "text-slate-600 dark:text-slate-300",
  },
};

export const CATEGORY_KEYS: TaskCategory[] = [
  "trabalho",
  "pessoal",
  "saude",
  "estudos",
  "financas",
  "casa",
  "outro",
];

export const ALARM_SOUND_LABELS: Record<AlarmSound, string> = {
  chime: "Cristal iOS",
  bell: "Sino suave",
  pulse: "Alarme intenso",
};

export const PROJECT_COLORS: Record<
  ProjectColor,
  { label: string; dot: string; text: string; bar: string }
> = {
  blue: {
    label: "Azul",
    dot: "bg-blue-600 dark:bg-blue-400",
    text: "text-blue-700 dark:text-blue-300",
    bar: "bg-blue-600 dark:bg-blue-500",
  },
  emerald: {
    label: "Verde",
    dot: "bg-emerald-600 dark:bg-emerald-400",
    text: "text-emerald-700 dark:text-emerald-300",
    bar: "bg-emerald-600 dark:bg-emerald-500",
  },
  amber: {
    label: "Âmbar",
    dot: "bg-amber-500 dark:bg-amber-400",
    text: "text-amber-700 dark:text-amber-300",
    bar: "bg-amber-500 dark:bg-amber-400",
  },
  rose: {
    label: "Coral",
    dot: "bg-rose-600 dark:bg-rose-400",
    text: "text-rose-700 dark:text-rose-300",
    bar: "bg-rose-600 dark:bg-rose-500",
  },
  violet: {
    label: "Violeta",
    dot: "bg-violet-600 dark:bg-violet-400",
    text: "text-violet-700 dark:text-violet-300",
    bar: "bg-violet-600 dark:bg-violet-500",
  },
  slate: {
    label: "Grafite",
    dot: "bg-slate-600 dark:bg-slate-400",
    text: "text-slate-700 dark:text-slate-300",
    bar: "bg-slate-600 dark:bg-slate-400",
  },
};

export function normalizeCategory(value?: string): TaskCategory {
  if (value && value in CATEGORY_META) {
    return value as TaskCategory;
  }
  return "pessoal";
}

export function normalizeAlarmOffset(value?: number): number {
  if (typeof value === "number" && (ALLOWED_ALARM_OFFSETS as readonly number[]).includes(value)) {
    return value;
  }
  return 0;
}

export function createSafeId(prefix = "id"): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, "")
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`.slice(0, 48);
}

export function getTodayKey(): string {
  return formatDateKey(new Date());
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToKey(dateKey: string, days: number): string {
  const parts = dateKey.split("-").map(Number);
  const year = parts[0] ?? new Date().getFullYear();
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return formatDateKey(new Date(year, month, day + days));
}

export function parseDateKey(dateKey: string): Date | null {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const parts = dateKey.split("-").map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (y === undefined || m === undefined || d === undefined) return null;
  return new Date(y, m - 1, d);
}

export function getTaskTriggerDate(task: Pick<TaskRecord, "dueDate" | "dueTime" | "alarmMinutesBefore">): Date | null {
  if (!task.dueDate || !task.dueTime) return null;
  const dateParts = task.dueDate.split("-").map(Number);
  const timeParts = task.dueTime.split(":").map(Number);
  const y = dateParts[0];
  const mo = dateParts[1];
  const d = dateParts[2];
  const h = timeParts[0];
  const mi = timeParts[1];
  if (
    y === undefined ||
    mo === undefined ||
    d === undefined ||
    h === undefined ||
    mi === undefined
  ) {
    return null;
  }
  const offsetMin = normalizeAlarmOffset(task.alarmMinutesBefore);
  const target = new Date(y, mo - 1, d, h, mi, 0, 0);
  target.setMinutes(target.getMinutes() - offsetMin);
  return target;
}

export function formatDueDateLabel(dueDate: string, dueTime?: string): string {
  if (!dueDate) return "";
  const today = getTodayKey();
  const tomorrow = addDaysToKey(today, 1);
  const yesterday = addDaysToKey(today, -1);

  let dayLabel = "";
  if (dueDate === today) {
    dayLabel = "Hoje";
  } else if (dueDate === tomorrow) {
    dayLabel = "Amanhã";
  } else if (dueDate === yesterday) {
    dayLabel = "Ontem";
  } else {
    const parsed = parseDateKey(dueDate);
    if (parsed) {
      dayLabel = new Intl.DateTimeFormat("pt-BR", {
        day: "numeric",
        month: "short",
      })
        .format(parsed)
        .replace(".", "");
    } else {
      dayLabel = dueDate;
    }
  }

  return dueTime ? `${dayLabel}, ${dueTime}` : dayLabel;
}

export function isTaskOverdue(task: Pick<TaskRecord, "dueDate" | "status">): boolean {
  if (task.status === "done" || !task.dueDate) return false;
  return task.dueDate < getTodayKey();
}

export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

export function sanitizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim().slice(0, BLUEPRINT_LIMITS.TAG_MAX);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= BLUEPRINT_LIMITS.TAGS_COUNT_MAX) break;
  }
  return cleaned;
}

export function sanitizeSubtasks(subtasks: SubtaskItem[]): SubtaskItem[] {
  const cleaned: SubtaskItem[] = [];
  for (const item of subtasks) {
    const title = item.title.trim().slice(0, BLUEPRINT_LIMITS.SUBTASK_TITLE_MAX);
    if (!title) continue;
    const id = BLUEPRINT_LIMITS.ID_PATTERN.test(item.id)
      ? item.id.slice(0, 64)
      : createSafeId("sub");
    cleaned.push({ id, title, done: Boolean(item.done) });
    if (cleaned.length >= BLUEPRINT_LIMITS.SUBTASKS_COUNT_MAX) break;
  }
  return cleaned;
}

export function timestampToMs(value?: TimestampLike | null): number {
  if (!value) return 0;
  if (typeof value.toDate === "function") {
    try {
      return value.toDate().getTime();
    } catch {
      return 0;
    }
  }
  if (typeof value.seconds === "number") {
    return value.seconds * 1000;
  }
  return 0;
}

export function getGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function formatWhatsAppNumber(phone?: string): string {
  return (phone ?? "").replace(/\D/g, "");
}

export function buildWeeklyReportFallback(
  displayName: string,
  tasks: TaskRecord[],
): string {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  const overdue = tasks.filter((t) => isTaskOverdue(t)).length;
  const inProgress = tasks.filter((t) => t.status === "in_progress").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const byCat = new Map<string, number>();
  for (const t of tasks) {
    if (t.status === "done") {
      const cat = CATEGORY_META[normalizeCategory(t.category)].label;
      byCat.set(cat, (byCat.get(cat) ?? 0) + 1);
    }
  }
  const topCat = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Nenhuma ainda";
  const topPending = tasks
    .filter((t) => t.status !== "done")
    .slice(0, 3)
    .map((t) => `• ${t.title}`)
    .join("\n");

  return [
    `*Tasky Manager — Relatório Semanal*`,
    `Olá, ${displayName}! Aqui está o resumo do seu progresso:`,
    ``,
    `• Total de tarefas: ${total}`,
    `• Concluídas: ${done} (${pct}%)`,
    `• Em progresso: ${inProgress}`,
    `• Atrasadas: ${overdue}`,
    `• Categoria em destaque: ${topCat}`,
    topPending ? `\n*Próximas prioridades:*\n${topPending}` : "",
    ``,
    `Gerado pelo Tasky Manager`,
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}
