import { useState } from "react";
import { Check, CheckSquare, Plus, Repeat } from "lucide-react";
import {
  formatBRL,
  formatShortDate,
  isFinanceTaskOverdue,
  RECURRENCE_LABELS,
  STATUS_META,
  TAG_META,
  type FinanceTask,
} from "@/lib/finance-types";

interface FinanceListViewProps {
  tasks: FinanceTask[];
  onSelectTask: (task: FinanceTask) => void;
  onToggleDone: (task: FinanceTask) => void;
  onQuickCreate: (title: string) => void;
}

export function FinanceListView({
  tasks,
  onSelectTask,
  onToggleDone,
  onQuickCreate,
}: FinanceListViewProps) {
  const [quickTitle, setQuickTitle] = useState("");

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = quickTitle.trim();
    if (!clean) return;
    onQuickCreate(clean);
    setQuickTitle("");
  };

  return (
    <div className="melfy-glass-card overflow-hidden rounded-2xl">
      {/* Desktop Compact Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <th className="w-10 py-2.5 pl-4 pr-1" aria-label="Concluir" />
              <th className="py-2.5 px-2">Tarefa</th>
              <th className="w-32 py-2.5 px-2">Status</th>
              <th className="w-24 py-2.5 px-2">Tag</th>
              <th className="w-28 py-2.5 px-2">Vencimento</th>
              <th className="w-28 py-2.5 px-2">Recorrência</th>
              <th className="w-32 py-2.5 pl-2 pr-4 text-right">Impacto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {tasks.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  Nenhuma tarefa corresponde ao filtro atual.
                </td>
              </tr>
            ) : (
              tasks.map((task) => {
                const isDone = task.status === "done";
                const overdue = isFinanceTaskOverdue(task);
                const statusInfo = STATUS_META[task.status];
                const tagInfo = TAG_META[task.tag];
                const checklistBlocks = task.blocks.filter((b) => b.type === "checklist");
                const checkedCount = checklistBlocks.filter((b) => b.checked).length;

                return (
                  <tr
                    key={task.id}
                    className={`group cursor-pointer transition-colors hover:bg-accent/50 ${
                      isDone ? "opacity-65" : ""
                    }`}
                    onClick={() => onSelectTask(task)}
                  >
                    <td
                      className="py-2.5 pl-4 pr-1"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleDone(task)}
                        aria-label={isDone ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                        className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                          isDone
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/45 hover:border-primary"
                        }`}
                      >
                        {isDone && <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />}
                      </button>
                    </td>

                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`truncate font-medium ${
                            isDone ? "line-through text-muted-foreground" : "text-foreground"
                          }`}
                        >
                          {task.title}
                        </span>
                        {checklistBlocks.length > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                            <CheckSquare className="h-3 w-3" aria-hidden="true" />
                            {checkedCount}/{checklistBlocks.length}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-2">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusInfo.textClass}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dotClass}`} aria-hidden="true" />
                        {statusInfo.short}
                      </span>
                    </td>

                    <td className="py-2.5 px-2">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${tagInfo.textClass}`}>
                        <span className={`h-2 w-2 rounded-full ${tagInfo.dotClass}`} aria-hidden="true" />
                        {tagInfo.label}
                      </span>
                    </td>

                    <td
                      className={`py-2.5 px-2 text-xs tabular-nums ${
                        overdue ? "font-semibold text-rose-600 dark:text-rose-400" : "text-muted-foreground"
                      }`}
                    >
                      {formatShortDate(task.dueDate)}
                    </td>

                    <td className="py-2.5 px-2 text-xs text-muted-foreground">
                      {task.recurrence !== "none" ? (
                        <span className="inline-flex items-center gap-1">
                          <Repeat className="h-3 w-3" aria-hidden="true" />
                          {RECURRENCE_LABELS[task.recurrence]}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>

                    <td className="py-2.5 pl-2 pr-4 text-right font-mono text-xs font-semibold text-foreground tabular-nums">
                      {task.estimatedImpact > 0 ? formatBRL(task.estimatedImpact) : "—"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Scannable Compact Rows */}
      <div className="divide-y divide-border/60 md:hidden">
        {tasks.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            Nenhuma tarefa corresponde ao filtro atual.
          </div>
        ) : (
          tasks.map((task) => {
            const isDone = task.status === "done";
            const overdue = isFinanceTaskOverdue(task);
            const tagInfo = TAG_META[task.tag];
            return (
              <div
                key={task.id}
                className={`flex min-h-[60px] items-start gap-2.5 px-3 py-2.5 ${
                  isDone ? "opacity-65" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleDone(task)}
                  aria-label={isDone ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                  className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-accent"
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                      isDone
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/45"
                    }`}
                  >
                    {isDone && <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTask(task)}
                  className="min-w-0 flex-1 py-1 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`text-sm font-medium leading-snug ${
                        isDone ? "line-through text-muted-foreground" : "text-foreground"
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.estimatedImpact > 0 && (
                      <span className="shrink-0 font-mono text-xs font-semibold text-foreground tabular-nums">
                        {formatBRL(task.estimatedImpact)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span className={`font-medium ${tagInfo.textClass}`}>{tagInfo.label}</span>
                    <span>·</span>
                    <span className={overdue ? "font-semibold text-rose-600 dark:text-rose-400" : ""}>
                      {formatShortDate(task.dueDate)}
                    </span>
                    {task.recurrence !== "none" && (
                      <>
                        <span>·</span>
                        <span>{RECURRENCE_LABELS[task.recurrence]}</span>
                      </>
                    )}
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Inline Notion-style Quick Add Row */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-border/80 bg-muted/20 px-3 py-2 sm:px-4"
      >
        <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="Nova tarefa rápida (Enter para adicionar)..."
          aria-label="Nova tarefa rápida"
          className="h-9 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        {quickTitle.trim() && (
          <button
            type="submit"
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            Adicionar
          </button>
        )}
      </form>
    </div>
  );
}
