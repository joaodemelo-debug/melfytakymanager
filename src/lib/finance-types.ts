export type FinanceTaskStatus = "todo" | "doing" | "done";
export type FinanceRecurrence = "none" | "weekly" | "monthly";
export type FinanceTag = "conta" | "meta" | "cartao";
export type FinanceViewMode = "list" | "kanban" | "calendar";

export type FinanceBlockType = "paragraph" | "checklist";

export interface FinanceBlock {
  id: string;
  type: FinanceBlockType;
  text: string;
  checked?: boolean;
}

export interface FinanceTask {
  id: string;
  title: string;
  status: FinanceTaskStatus;
  dueDate: string; // YYYY-MM-DD or ""
  recurrence: FinanceRecurrence;
  tag: FinanceTag;
  estimatedImpact: number; // numeric currency estimate >= 0
  order: number;
  blocks: FinanceBlock[];
  ledgerEntryId?: string | undefined;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntry {
  id: string;
  taskId?: string | undefined;
  description: string;
  amount: number;
  category: FinanceTag;
  date: string; // YYYY-MM-DD
  note?: string | undefined;
  createdAt: string;
}

export type FinanceAiAction = "breakdown" | "prioritize" | "from_alerts" | "suggest_ledger";

export interface AiBreakdownSubtask {
  text: string;
  rationale: string;
}

export interface AiBreakdownResult {
  subtasks: AiBreakdownSubtask[];
}

export interface AiPrioritizedItem {
  taskId: string;
  title: string;
  reason: string;
  priorityRank: number;
  suggestedAction: string;
}

export interface AiPrioritizeResult {
  headline: string;
  orderedTaskIds: string[];
  items: AiPrioritizedItem[];
}

export interface AiSuggestedTask {
  title: string;
  tag: FinanceTag;
  dueDate: string;
  estimatedImpact: number;
  recurrence: FinanceRecurrence;
  reason: string;
}

export interface AiAlertsToTasksResult {
  summary: string;
  tasks: AiSuggestedTask[];
}

export interface AiLedgerSuggestionResult {
  description: string;
  amount: number;
  category: FinanceTag;
  date: string;
  note: string;
}

export interface AiEnvelope<T> {
  data: T;
  source: "ai" | "fallback";
  notice?: string | undefined;
  quotaUsed: number;
  quotaLimit: number;
}

export interface AiQuotaState {
  monthKey: string; // YYYY-MM
  used: number;
  limit: number;
}

export const AI_MONTHLY_FREE_LIMIT = 15;

export const STATUS_META: Record<
  FinanceTaskStatus,
  { label: string; short: string; dotClass: string; textClass: string }
> = {
  todo: {
    label: "A fazer",
    short: "A fazer",
    dotClass: "bg-slate-400 dark:bg-emerald-100/40",
    textClass: "text-muted-foreground",
  },
  doing: {
    label: "Em andamento",
    short: "Andamento",
    dotClass: "bg-amber-500 dark:bg-amber-400",
    textClass: "text-amber-700 dark:text-amber-300",
  },
  done: {
    label: "Concluído",
    short: "Concluído",
    dotClass: "bg-emerald-600 dark:bg-emerald-400",
    textClass: "text-emerald-700 dark:text-emerald-400",
  },
};

export const TAG_META: Record<
  FinanceTag,
  { label: string; dotClass: string; textClass: string; hex: string }
> = {
  conta: {
    label: "Conta",
    dotClass: "bg-rose-500 dark:bg-rose-400",
    textClass: "text-rose-700 dark:text-rose-300",
    hex: "#fb7185",
  },
  cartao: {
    label: "Cartão",
    dotClass: "bg-amber-500 dark:bg-amber-400",
    textClass: "text-amber-700 dark:text-amber-300",
    hex: "#fbbf24",
  },
  meta: {
    label: "Meta",
    dotClass: "bg-emerald-600 dark:bg-emerald-400",
    textClass: "text-emerald-700 dark:text-emerald-300",
    hex: "#4ade80",
  },
};

export const RECURRENCE_LABELS: Record<FinanceRecurrence, string> = {
  none: "Nenhuma",
  weekly: "Semanal",
  monthly: "Mensal",
};

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
});

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return brlFormatter.format(safe);
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const parts = baseIso.split("-").map(Number);
  const year = parts[0] ?? new Date().getFullYear();
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  const target = new Date(year, month, day + days);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, "0");
  const d = String(target.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addMonthsIso(baseIso: string, months: number): string {
  const parts = baseIso.split("-").map(Number);
  const year = parts[0] ?? new Date().getFullYear();
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  const target = new Date(year, month + months, day);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, "0");
  const d = String(target.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return "—";
  const today = getTodayIso();
  if (iso === today) return "Hoje";
  if (iso === addDaysIso(today, 1)) return "Amanhã";
  if (iso === addDaysIso(today, -1)) return "Ontem";
  const parts = iso.split("-").map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (y === undefined || m === undefined || d === undefined) return iso;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" })
    .format(new Date(y, m - 1, d))
    .replace(".", "");
}

export function isFinanceTaskOverdue(task: Pick<FinanceTask, "dueDate" | "status">): boolean {
  if (task.status === "done" || !task.dueDate) return false;
  return task.dueDate < getTodayIso();
}

export function makeId(prefix = "ft"): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}
