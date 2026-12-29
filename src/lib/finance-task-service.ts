import {
  addDaysIso,
  AI_MONTHLY_FREE_LIMIT,
  getCurrentMonthKey,
  getTodayIso,
  makeId,
  type AiQuotaState,
  type FinanceBlock,
  type FinanceRecurrence,
  type FinanceTag,
  type FinanceTask,
  type FinanceTaskStatus,
  type LedgerEntry,
} from "./finance-types";

export interface CreateFinanceTaskInput {
  title: string;
  status?: FinanceTaskStatus;
  dueDate?: string;
  recurrence?: FinanceRecurrence;
  tag?: FinanceTag;
  estimatedImpact?: number;
  blocks?: FinanceBlock[];
  order?: number;
}

export interface FinanceTaskRepository {
  listTasks(): Promise<FinanceTask[]>;
  saveTasks(tasks: FinanceTask[]): Promise<void>;
  createTask(input: CreateFinanceTaskInput): Promise<FinanceTask>;
  updateTask(id: string, patch: Partial<Omit<FinanceTask, "id" | "createdAt">>): Promise<FinanceTask | null>;
  deleteTask(id: string): Promise<void>;
  reorderTasks(orderedIds: string[]): Promise<FinanceTask[]>;
  listLedgerEntries(): Promise<LedgerEntry[]>;
  addLedgerEntry(entry: Omit<LedgerEntry, "id" | "createdAt">): Promise<LedgerEntry>;
  deleteLedgerEntry(id: string): Promise<void>;
}

const TASKS_STORAGE_KEY = "tasky_fin_tasks_v1";
const LEDGER_STORAGE_KEY = "tasky_fin_ledger_v1";
const AI_QUOTA_STORAGE_KEY = "tasky_fin_ai_quota_v1";

function buildInitialSeedTasks(): FinanceTask[] {
  const today = getTodayIso();
  const nowIso = new Date().toISOString();
  return [
    {
      id: makeId("ft"),
      title: "Pagar fatura do cartão principal",
      status: "todo",
      dueDate: addDaysIso(today, 1),
      recurrence: "monthly",
      tag: "cartao",
      estimatedImpact: 2450.8,
      order: 0,
      blocks: [
        {
          id: makeId("blk"),
          type: "paragraph",
          text: "Conferir lançamentos parcelados e assinaturas antes de confirmar o pagamento total.",
        },
        { id: makeId("blk"), type: "checklist", text: "Revisar compras acima de R$ 100", checked: true },
        { id: makeId("blk"), type: "checklist", text: "Agendar débito antes do vencimento", checked: false },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: makeId("ft"),
      title: "Aluguel e condomínio do apartamento",
      status: "doing",
      dueDate: today,
      recurrence: "monthly",
      tag: "conta",
      estimatedImpact: 1850,
      order: 1,
      blocks: [
        { id: makeId("blk"), type: "paragraph", text: "Boleto enviado por e-mail pela administradora." },
        { id: makeId("blk"), type: "checklist", text: "Baixar PDF atualizado", checked: true },
        { id: makeId("blk"), type: "checklist", text: "Transferir via Pix e salvar comprovante", checked: false },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: makeId("ft"),
      title: "Conta de energia elétrica",
      status: "todo",
      dueDate: addDaysIso(today, -1),
      recurrence: "monthly",
      tag: "conta",
      estimatedImpact: 214.35,
      order: 2,
      blocks: [
        { id: makeId("blk"), type: "paragraph", text: "Venceu ontem — pagar hoje para evitar multa e juros diários." },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: makeId("ft"),
      title: "Aporte mensal da reserva de emergência",
      status: "todo",
      dueDate: addDaysIso(today, 4),
      recurrence: "monthly",
      tag: "meta",
      estimatedImpact: 800,
      order: 3,
      blocks: [
        { id: makeId("blk"), type: "checklist", text: "Confirmar sobra no saldo da conta corrente", checked: false },
        { id: makeId("blk"), type: "checklist", text: "Aplicar em CDB liquidez diária", checked: false },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: makeId("ft"),
      title: "Internet fibra residencial",
      status: "done",
      dueDate: addDaysIso(today, -3),
      recurrence: "monthly",
      tag: "conta",
      estimatedImpact: 119.9,
      order: 4,
      blocks: [
        { id: makeId("blk"), type: "paragraph", text: "Fatura quitada via débito automático." },
      ],
      ledgerEntryId: "led_seed_1",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: makeId("ft"),
      title: "Revisar limite de gastos com lazer da semana",
      status: "todo",
      dueDate: addDaysIso(today, 2),
      recurrence: "weekly",
      tag: "meta",
      estimatedImpact: 350,
      order: 5,
      blocks: [
        { id: makeId("blk"), type: "paragraph", text: "Manter gastos variáveis dentro da meta semanal de R$ 350." },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

function buildInitialSeedLedger(): LedgerEntry[] {
  const today = getTodayIso();
  return [
    {
      id: "led_seed_1",
      description: "Internet fibra residencial",
      amount: 119.9,
      category: "conta",
      date: addDaysIso(today, -3),
      note: "Registrado após conclusão da tarefa.",
      createdAt: new Date().toISOString(),
    },
  ];
}

function safeReadJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota/storage errors
  }
}

export class LocalStorageFinanceRepository implements FinanceTaskRepository {
  async listTasks(): Promise<FinanceTask[]> {
    const stored = safeReadJson<FinanceTask[]>(TASKS_STORAGE_KEY);
    if (stored && Array.isArray(stored)) {
      return [...stored].sort((a, b) => a.order - b.order);
    }
    const seed = buildInitialSeedTasks();
    safeWriteJson(TASKS_STORAGE_KEY, seed);
    return seed;
  }

  async saveTasks(tasks: FinanceTask[]): Promise<void> {
    safeWriteJson(TASKS_STORAGE_KEY, tasks);
  }

  async createTask(input: CreateFinanceTaskInput): Promise<FinanceTask> {
    const current = await this.listTasks();
    const nowIso = new Date().toISOString();
    const maxOrder = current.reduce((acc, item) => Math.max(acc, item.order), -1);
    const task: FinanceTask = {
      id: makeId("ft"),
      title: input.title.trim() || "Nova tarefa financeira",
      status: input.status ?? "todo",
      dueDate: input.dueDate ?? getTodayIso(),
      recurrence: input.recurrence ?? "none",
      tag: input.tag ?? "conta",
      estimatedImpact: Math.max(0, Number(input.estimatedImpact ?? 0) || 0),
      order: input.order ?? maxOrder + 1,
      blocks:
        input.blocks && input.blocks.length > 0
          ? input.blocks
          : [{ id: makeId("blk"), type: "paragraph", text: "" }],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const next = [...current, task];
    safeWriteJson(TASKS_STORAGE_KEY, next);
    return task;
  }

  async updateTask(
    id: string,
    patch: Partial<Omit<FinanceTask, "id" | "createdAt">>,
  ): Promise<FinanceTask | null> {
    const current = await this.listTasks();
    const index = current.findIndex((t) => t.id === id);
    if (index === -1) return null;
    const existing = current[index];
    if (!existing) return null;
    const updated: FinanceTask = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    const next = [...current];
    next[index] = updated;
    safeWriteJson(TASKS_STORAGE_KEY, next);
    return updated;
  }

  async deleteTask(id: string): Promise<void> {
    const current = await this.listTasks();
    const next = current.filter((t) => t.id !== id);
    safeWriteJson(TASKS_STORAGE_KEY, next);
  }

  async reorderTasks(orderedIds: string[]): Promise<FinanceTask[]> {
    const current = await this.listTasks();
    const rank = new Map<string, number>();
    orderedIds.forEach((id, idx) => rank.set(id, idx));
    const sorted = [...current].sort((a, b) => {
      const ra = rank.has(a.id) ? (rank.get(a.id) ?? 9999) : 9999 + a.order;
      const rb = rank.has(b.id) ? (rank.get(b.id) ?? 9999) : 9999 + b.order;
      return ra - rb;
    });
    const reindexed = sorted.map((t, idx) => ({ ...t, order: idx }));
    safeWriteJson(TASKS_STORAGE_KEY, reindexed);
    return reindexed;
  }

  async listLedgerEntries(): Promise<LedgerEntry[]> {
    const stored = safeReadJson<LedgerEntry[]>(LEDGER_STORAGE_KEY);
    if (stored && Array.isArray(stored)) {
      return stored;
    }
    const seed = buildInitialSeedLedger();
    safeWriteJson(LEDGER_STORAGE_KEY, seed);
    return seed;
  }

  async addLedgerEntry(entry: Omit<LedgerEntry, "id" | "createdAt">): Promise<LedgerEntry> {
    const current = await this.listLedgerEntries();
    const created: LedgerEntry = {
      ...entry,
      id: makeId("led"),
      amount: Math.max(0, Number(entry.amount) || 0),
      createdAt: new Date().toISOString(),
    };
    const next = [created, ...current];
    safeWriteJson(LEDGER_STORAGE_KEY, next);
    return created;
  }

  async deleteLedgerEntry(id: string): Promise<void> {
    const current = await this.listLedgerEntries();
    safeWriteJson(
      LEDGER_STORAGE_KEY,
      current.filter((item) => item.id !== id),
    );
  }
}

/**
 * Adaptador REST pronto para substituir o localStorage por API com Bearer token.
 * Exemplo de uso futuro:
 *   export const financeTaskService = new RestApiFinanceRepository({
 *     baseUrl: "/api/finance",
 *     getBearerToken: () => sessionToken,
 *   });
 */
export class RestApiFinanceRepository implements FinanceTaskRepository {
  constructor(
    private readonly config: {
      baseUrl: string;
      getBearerToken: () => string | null;
    },
  ) {}

  private headers(): HeadersInit {
    const token = this.config.getBearerToken();
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  async listTasks(): Promise<FinanceTask[]> {
    const res = await fetch(`${this.config.baseUrl}/tasks`, { headers: this.headers() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as FinanceTask[];
  }

  async saveTasks(tasks: FinanceTask[]): Promise<void> {
    const res = await fetch(`${this.config.baseUrl}/tasks/bulk`, {
      method: "PUT",
      headers: this.headers(),
      body: JSON.stringify({ tasks }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }

  async createTask(input: CreateFinanceTaskInput): Promise<FinanceTask> {
    const res = await fetch(`${this.config.baseUrl}/tasks`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as FinanceTask;
  }

  async updateTask(
    id: string,
    patch: Partial<Omit<FinanceTask, "id" | "createdAt">>,
  ): Promise<FinanceTask | null> {
    const res = await fetch(`${this.config.baseUrl}/tasks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: this.headers(),
      body: JSON.stringify(patch),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as FinanceTask;
  }

  async deleteTask(id: string): Promise<void> {
    const res = await fetch(`${this.config.baseUrl}/tasks/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }

  async reorderTasks(orderedIds: string[]): Promise<FinanceTask[]> {
    const res = await fetch(`${this.config.baseUrl}/tasks/reorder`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ orderedIds }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as FinanceTask[];
  }

  async listLedgerEntries(): Promise<LedgerEntry[]> {
    const res = await fetch(`${this.config.baseUrl}/ledger`, { headers: this.headers() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as LedgerEntry[];
  }

  async addLedgerEntry(entry: Omit<LedgerEntry, "id" | "createdAt">): Promise<LedgerEntry> {
    const res = await fetch(`${this.config.baseUrl}/ledger`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(entry),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as LedgerEntry;
  }

  async deleteLedgerEntry(id: string): Promise<void> {
    const res = await fetch(`${this.config.baseUrl}/ledger/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }
}

export const financeTaskService: FinanceTaskRepository = new LocalStorageFinanceRepository();

export function getAiQuota(): AiQuotaState {
  const monthKey = getCurrentMonthKey();
  const stored = safeReadJson<AiQuotaState>(AI_QUOTA_STORAGE_KEY);
  if (!stored || stored.monthKey !== monthKey) {
    const fresh: AiQuotaState = { monthKey, used: 0, limit: AI_MONTHLY_FREE_LIMIT };
    safeWriteJson(AI_QUOTA_STORAGE_KEY, fresh);
    return fresh;
  }
  return {
    monthKey,
    used: Math.max(0, Number(stored.used) || 0),
    limit: AI_MONTHLY_FREE_LIMIT,
  };
}

export function consumeAiQuota(): AiQuotaState {
  const current = getAiQuota();
  const next: AiQuotaState = {
    ...current,
    used: current.used + 1,
  };
  safeWriteJson(AI_QUOTA_STORAGE_KEY, next);
  return next;
}
