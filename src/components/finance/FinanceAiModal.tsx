import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ListChecks,
  Loader2,
  ReceiptText,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import {
  formatBRL,
  formatShortDate,
  RECURRENCE_LABELS,
  TAG_META,
  type AiAlertsToTasksResult,
  type AiBreakdownResult,
  type AiLedgerSuggestionResult,
  type AiPrioritizeResult,
  type AiQuotaState,
  type FinanceAiAction,
  type FinanceTag,
  type FinanceTask,
  type LedgerEntry,
} from "@/lib/finance-types";
import {
  requestAlertsToTasksAi,
  requestBreakdownAi,
  requestLedgerSuggestionAi,
  requestPrioritizeAi,
} from "@/lib/finance-ai-client";

interface FinanceAiModalProps {
  open: boolean;
  initialTab: FinanceAiAction;
  targetTask: FinanceTask | null;
  tasks: FinanceTask[];
  quota: AiQuotaState;
  onClose: () => void;
  onQuotaChanged: () => void;
  onApplyPrioritize: (orderedTaskIds: string[]) => void;
  onApplyNewTasks: (
    newTasks: Array<{
      title: string;
      tag: FinanceTag;
      dueDate: string;
      estimatedImpact: number;
      recurrence: "none" | "weekly" | "monthly";
    }>,
  ) => void;
  onApplySubtasks: (taskId: string, texts: string[]) => void;
  onApplyLedgerEntry: (
    entry: Omit<LedgerEntry, "id" | "createdAt">,
    taskId?: string,
  ) => void;
}

const SAMPLE_ALERT_PROMPT =
  "Orçamento de lazer em 85% do limite do mês (R$ 425 de R$ 500).\nFatura do cartão secundário vence em 3 dias (R$ 680).\nMeta de viagem está R$ 300 atrasada este mês.";

export function FinanceAiModal({
  open,
  initialTab,
  targetTask,
  tasks,
  quota,
  onClose,
  onQuotaChanged,
  onApplyPrioritize,
  onApplyNewTasks,
  onApplySubtasks,
  onApplyLedgerEntry,
}: FinanceAiModalProps) {
  const [tab, setTab] = useState<FinanceAiAction>(initialTab);
  const [loading, setLoading] = useState(false);
  const [sourceMeta, setSourceMeta] = useState<{ source: "ai" | "fallback"; notice?: string } | null>(null);

  // Breakdown state
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [breakdownResult, setBreakdownResult] = useState<AiBreakdownResult | null>(null);
  const [selectedSubtasks, setSelectedSubtasks] = useState<Set<number>>(new Set());

  // Prioritize state
  const [prioritizeResult, setPrioritizeResult] = useState<AiPrioritizeResult | null>(null);
  const [applyOrderChecked, setApplyOrderChecked] = useState(true);

  // Alerts state
  const [alertsInput, setAlertsInput] = useState(SAMPLE_ALERT_PROMPT);
  const [alertsResult, setAlertsResult] = useState<AiAlertsToTasksResult | null>(null);
  const [selectedAlertIndexes, setSelectedAlertIndexes] = useState<Set<number>>(new Set());

  // Ledger state
  const [ledgerDraft, setLedgerDraft] = useState<AiLedgerSuggestionResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setSourceMeta(null);
    setBreakdownResult(null);
    setPrioritizeResult(null);
    setAlertsResult(null);
    setLedgerDraft(null);
    setApplyOrderChecked(true);
    const openFirst = targetTask ?? tasks.find((t) => t.status !== "done") ?? tasks[0];
    setSelectedTaskId(openFirst?.id ?? "");
  }, [open, initialTab, targetTask, tasks]);

  if (!open) return null;

  const currentTask = tasks.find((t) => t.id === selectedTaskId) ?? targetTask ?? null;
  const quotaPct = Math.min(100, Math.round((quota.used / Math.max(1, quota.limit)) * 100));

  const runPrioritize = async () => {
    setLoading(true);
    setSourceMeta(null);
    try {
      const res = await requestPrioritizeAi(tasks);
      setPrioritizeResult(res.data);
      setSourceMeta({
        source: res.source,
        ...(res.notice ? { notice: res.notice } : {}),
      });
      onQuotaChanged();
    } finally {
      setLoading(false);
    }
  };

  const runBreakdown = async () => {
    if (!currentTask) return;
    setLoading(true);
    setSourceMeta(null);
    try {
      const res = await requestBreakdownAi(currentTask);
      setBreakdownResult(res.data);
      setSelectedSubtasks(new Set(res.data.subtasks.map((_, idx) => idx)));
      setSourceMeta({
        source: res.source,
        ...(res.notice ? { notice: res.notice } : {}),
      });
      onQuotaChanged();
    } finally {
      setLoading(false);
    }
  };

  const runFromAlerts = async () => {
    if (!alertsInput.trim()) return;
    setLoading(true);
    setSourceMeta(null);
    try {
      const res = await requestAlertsToTasksAi(alertsInput);
      setAlertsResult(res.data);
      setSelectedAlertIndexes(new Set(res.data.tasks.map((_, idx) => idx)));
      setSourceMeta({
        source: res.source,
        ...(res.notice ? { notice: res.notice } : {}),
      });
      onQuotaChanged();
    } finally {
      setLoading(false);
    }
  };

  const runSuggestLedger = async () => {
    if (!currentTask) return;
    setLoading(true);
    setSourceMeta(null);
    try {
      const res = await requestLedgerSuggestionAi(currentTask);
      setLedgerDraft(res.data);
      setSourceMeta({
        source: res.source,
        ...(res.notice ? { notice: res.notice } : {}),
      });
      onQuotaChanged();
    } finally {
      setLoading(false);
    }
  };

  const tabs: Array<{ id: FinanceAiAction; label: string; icon: typeof Sparkles }> = [
    { id: "prioritize", label: "Priorizar hoje", icon: Target },
    { id: "from_alerts", label: "Alertas → Tarefas", icon: AlertTriangle },
    { id: "breakdown", label: "Quebrar tarefa", icon: ListChecks },
    { id: "suggest_ledger", label: "Lançar extrato", icon: ReceiptText },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[3px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Assistente IA de tarefas financeiras"
    >
      <div className="melfy-sheet-surface animate-ios-sheet flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl sm:max-w-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-foreground">
              <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
              Assistente IA Financeiro
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Sob demanda com JSON estruturado e preview antes de aplicar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar assistente IA"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        {/* Free-tier Quota Strip */}
        <div className="flex items-center justify-between gap-4 border-b border-border/60 bg-muted/20 px-5 py-2.5 text-[11px]">
          <span className="font-medium text-muted-foreground">
            Plano gratuito:{" "}
            <strong className="font-mono text-foreground tabular-nums">
              {quota.used}/{quota.limit}
            </strong>{" "}
            gerações neste mês
          </span>
          <div className="h-1.5 w-28 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${quotaPct}%` }}
            />
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-border/60 px-5 py-2.5">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSourceMeta(null);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {sourceMeta && (
            <div
              className={`rounded-xl border px-3.5 py-2 text-xs ${
                sourceMeta.source === "ai"
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              }`}
            >
              <strong>{sourceMeta.source === "ai" ? "IA Gemini (JSON estrito)" : "Fallback local (heurística)"}</strong>
              {sourceMeta.notice ? ` — ${sourceMeta.notice}` : ""}
            </div>
          )}

          {/* TAB 1: PRIORITIZE */}
          {tab === "prioritize" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Reordena suas tarefas abertas priorizando o que evita multa/juros e destrava metas.
                </p>
                <button
                  type="button"
                  onClick={() => void runPrioritize()}
                  disabled={loading}
                  className="melfy-sheet-cta inline-flex min-h-[38px] items-center gap-1.5 px-4 text-xs"
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Organizar hoje com IA
                </button>
              </div>

              {prioritizeResult && (
                <div className="space-y-3 rounded-2xl border border-border/80 bg-background/40 p-4">
                  <p className="text-sm font-semibold text-foreground">{prioritizeResult.headline}</p>
                  <ol className="space-y-2">
                    {prioritizeResult.items.map((item) => (
                      <li
                        key={item.taskId}
                        className="flex items-start gap-3 rounded-xl bg-card/70 px-3 py-2.5 text-xs"
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20 font-mono text-[11px] font-bold text-primary">
                          {item.priorityRank}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">{item.title}</p>
                          <p className="mt-0.5 text-muted-foreground">
                            {item.reason} · <span className="text-foreground/85">{item.suggestedAction}</span>
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>

                  {prioritizeResult.orderedTaskIds.length > 0 && (
                    <div className="space-y-3 border-t border-border/60 pt-3">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <input
                          type="checkbox"
                          checked={applyOrderChecked}
                          onChange={(e) => setApplyOrderChecked(e.target.checked)}
                          className="accent-emerald-500"
                        />
                        Confirmar reordenação em lote na lista principal
                      </label>
                      <button
                        type="button"
                        disabled={!applyOrderChecked}
                        onClick={() => {
                          onApplyPrioritize(prioritizeResult.orderedTaskIds);
                          onClose();
                        }}
                        className="melfy-sheet-cta inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 text-xs"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Aplicar ordem recomendada
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ALERTS -> TASKS */}
          {tab === "from_alerts" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="ai-alerts-input" className="text-xs font-semibold text-foreground">
                  Cole ou resuma seus alertas financeiros
                </label>
                <textarea
                  id="ai-alerts-input"
                  rows={4}
                  value={alertsInput}
                  onChange={(e) => setAlertsInput(e.target.value)}
                  placeholder="Ex.: Orçamento de lazer em 85%, fatura do cartão vence dia 10 (R$ 1.200)..."
                  className="w-full rounded-xl border border-input bg-background/60 p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void runFromAlerts()}
                    disabled={loading || !alertsInput.trim()}
                    className="melfy-sheet-cta inline-flex min-h-[38px] items-center gap-1.5 px-4 text-xs"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Gerar tarefas sugeridas
                  </button>
                </div>
              </div>

              {alertsResult && (
                <div className="space-y-3 rounded-2xl border border-border/80 bg-background/40 p-4">
                  <p className="text-xs font-semibold text-foreground">{alertsResult.summary}</p>
                  <div className="space-y-2">
                    {alertsResult.tasks.map((item, idx) => {
                      const checked = selectedAlertIndexes.has(idx);
                      return (
                        <label
                          key={`${item.title}_${idx}`}
                          className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-card/75 px-3 py-2.5 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedAlertIndexes((prev) => {
                                const next = new Set(prev);
                                if (next.has(idx)) next.delete(idx);
                                else next.add(idx);
                                return next;
                              })
                            }
                            className="mt-0.5 accent-emerald-500"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-foreground">{item.title}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              <span className={TAG_META[item.tag].textClass}>{TAG_META[item.tag].label}</span>
                              {" · "}
                              {formatShortDate(item.dueDate)}
                              {item.estimatedImpact > 0 ? ` · ${formatBRL(item.estimatedImpact)}` : ""}
                              {item.recurrence !== "none" ? ` · ${RECURRENCE_LABELS[item.recurrence]}` : ""}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">{item.reason}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={selectedAlertIndexes.size === 0}
                    onClick={() => {
                      const chosen = alertsResult.tasks.filter((_, idx) =>
                        selectedAlertIndexes.has(idx),
                      );
                      onApplyNewTasks(chosen);
                      onClose();
                    }}
                    className="melfy-sheet-cta min-h-[42px] w-full text-xs"
                  >
                    Criar {selectedAlertIndexes.size} tarefa(s) selecionada(s)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BREAKDOWN */}
          {tab === "breakdown" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="ai-breakdown-task" className="text-xs font-semibold text-foreground">
                  Escolha uma tarefa para quebrar em checklist (3 a 5 itens)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    id="ai-breakdown-task"
                    value={selectedTaskId}
                    onChange={(e) => {
                      setSelectedTaskId(e.target.value);
                      setBreakdownResult(null);
                    }}
                    className="melfy-select min-h-[40px] flex-1 rounded-xl border border-input bg-background/60 px-3 text-xs text-foreground"
                  >
                    {tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.estimatedImpact > 0 ? formatBRL(t.estimatedImpact) : TAG_META[t.tag].label})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void runBreakdown()}
                    disabled={loading || !currentTask}
                    className="melfy-sheet-cta inline-flex min-h-[40px] items-center justify-center gap-1.5 px-4 text-xs whitespace-nowrap"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Gerar subtarefas
                  </button>
                </div>
              </div>

              {breakdownResult && currentTask && (
                <div className="space-y-3 rounded-2xl border border-border/80 bg-background/40 p-4">
                  <div className="space-y-2">
                    {breakdownResult.subtasks.map((item, idx) => (
                      <label
                        key={`${item.text}_${idx}`}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-card/75 px-3 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={selectedSubtasks.has(idx)}
                          onChange={() =>
                            setSelectedSubtasks((prev) => {
                              const next = new Set(prev);
                              if (next.has(idx)) next.delete(idx);
                              else next.add(idx);
                              return next;
                            })
                          }
                          className="mt-0.5 accent-emerald-500"
                        />
                        <span>
                          <span className="block font-semibold text-foreground">{item.text}</span>
                          <span className="block text-[11px] text-muted-foreground">{item.rationale}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={selectedSubtasks.size === 0}
                    onClick={() => {
                      const texts = breakdownResult.subtasks
                        .filter((_, idx) => selectedSubtasks.has(idx))
                        .map((i) => i.text);
                      onApplySubtasks(currentTask.id, texts);
                      onClose();
                    }}
                    className="melfy-sheet-cta min-h-[42px] w-full text-xs"
                  >
                    Adicionar {selectedSubtasks.size} item(ns) ao checklist
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: SUGGEST LEDGER ENTRY */}
          {tab === "suggest_ledger" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="ai-ledger-task" className="text-xs font-semibold text-foreground">
                  Tarefa para lançar no extrato financeiro
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    id="ai-ledger-task"
                    value={selectedTaskId}
                    onChange={(e) => {
                      setSelectedTaskId(e.target.value);
                      setLedgerDraft(null);
                    }}
                    className="melfy-select min-h-[40px] flex-1 rounded-xl border border-input bg-background/60 px-3 text-xs text-foreground"
                  >
                    {tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} — {formatBRL(t.estimatedImpact)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void runSuggestLedger()}
                    disabled={loading || !currentTask}
                    className="melfy-sheet-cta inline-flex min-h-[40px] items-center justify-center gap-1.5 px-4 text-xs whitespace-nowrap"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Preparar lançamento
                  </button>
                </div>
              </div>

              {ledgerDraft && (
                <div className="space-y-3 rounded-2xl border border-border/80 bg-background/40 p-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-muted-foreground" htmlFor="led-desc">
                      Descrição
                    </label>
                    <input
                      id="led-desc"
                      type="text"
                      value={ledgerDraft.description}
                      onChange={(e) =>
                        setLedgerDraft({ ...ledgerDraft, description: e.target.value })
                      }
                      className="min-h-[38px] w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <label className="font-semibold text-muted-foreground" htmlFor="led-amount">
                        Valor (R$)
                      </label>
                      <input
                        id="led-amount"
                        type="number"
                        step="0.01"
                        min="0"
                        value={ledgerDraft.amount}
                        onChange={(e) =>
                          setLedgerDraft({
                            ...ledgerDraft,
                            amount: Math.max(0, Number.parseFloat(e.target.value) || 0),
                          })
                        }
                        className="min-h-[38px] w-full rounded-xl border border-input bg-card px-3 font-mono text-sm text-foreground tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="font-semibold text-muted-foreground" htmlFor="led-cat">
                        Categoria
                      </label>
                      <select
                        id="led-cat"
                        value={ledgerDraft.category}
                        onChange={(e) =>
                          setLedgerDraft({ ...ledgerDraft, category: e.target.value as FinanceTag })
                        }
                        className="melfy-select min-h-[38px] w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground"
                      >
                        <option value="conta">Conta</option>
                        <option value="cartao">Cartão</option>
                        <option value="meta">Meta</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="font-semibold text-muted-foreground" htmlFor="led-date">
                        Data
                      </label>
                      <input
                        id="led-date"
                        type="date"
                        value={ledgerDraft.date}
                        onChange={(e) => setLedgerDraft({ ...ledgerDraft, date: e.target.value })}
                        className="min-h-[38px] w-full rounded-xl border border-input bg-card px-3 font-mono text-sm text-foreground"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyLedgerEntry(
                        {
                          description: ledgerDraft.description.trim() || "Lançamento",
                          amount: ledgerDraft.amount,
                          category: ledgerDraft.category,
                          date: ledgerDraft.date,
                          note: ledgerDraft.note,
                          ...(currentTask ? { taskId: currentTask.id } : {}),
                        },
                        currentTask?.id,
                      );
                      onClose();
                    }}
                    className="melfy-sheet-cta min-h-[42px] w-full text-xs"
                  >
                    Confirmar lançamento de {formatBRL(ledgerDraft.amount)} no extrato
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
