import { useEffect, useState } from "react";
import {
  Check,
  CheckSquare,
  FileText,
  Loader2,
  Plus,
  ReceiptText,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  formatBRL,
  makeId,
  RECURRENCE_LABELS,
  STATUS_META,
  TAG_META,
  type AiBreakdownSubtask,
  type FinanceBlock,
  type FinanceBlockType,
  type FinanceRecurrence,
  type FinanceTag,
  type FinanceTask,
  type FinanceTaskStatus,
} from "@/lib/finance-types";
import { requestBreakdownAi } from "@/lib/finance-ai-client";

interface FinanceTaskDrawerProps {
  task: FinanceTask | null;
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<Omit<FinanceTask, "id" | "createdAt">>) => void;
  onDelete: (id: string) => void;
  onRequestLedgerFromTask: (task: FinanceTask) => void;
  onQuotaChanged: () => void;
}

const SLASH_COMMANDS: Array<{ type: FinanceBlockType; cmd: string; label: string; desc: string }> = [
  { type: "checklist", cmd: "/checklist", label: "Checklist", desc: "Item com caixa de seleção" },
  { type: "paragraph", cmd: "/nota", label: "Nota", desc: "Bloco de texto simples" },
];

export function FinanceTaskDrawer({
  task,
  onClose,
  onUpdate,
  onDelete,
  onRequestLedgerFromTask,
  onQuotaChanged,
}: FinanceTaskDrawerProps) {
  const [slashBlockId, setSlashBlockId] = useState<string | null>(null);
  const [slashFilter, setSlashFilter] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [previewItems, setPreviewItems] = useState<Array<AiBreakdownSubtask & { selected: boolean }> | null>(null);
  const [previewMeta, setPreviewMeta] = useState<{ source: "ai" | "fallback"; notice?: string } | null>(null);

  useEffect(() => {
    setSlashBlockId(null);
    setSlashFilter("");
    setPreviewItems(null);
    setPreviewMeta(null);
  }, [task?.id]);

  if (!task) return null;

  const updateBlocks = (blocks: FinanceBlock[]) => {
    onUpdate(task.id, { blocks });
  };

  const handleBlockTextChange = (blockId: string, value: string) => {
    if (value.startsWith("/")) {
      setSlashBlockId(blockId);
      setSlashFilter(value.toLowerCase());
    } else if (slashBlockId === blockId) {
      setSlashBlockId(null);
      setSlashFilter("");
    }
    const next = task.blocks.map((b) => (b.id === blockId ? { ...b, text: value } : b));
    updateBlocks(next);
  };

  const applySlashCommand = (blockId: string, nextType: FinanceBlockType) => {
    const next = task.blocks.map((b) =>
      b.id === blockId
        ? {
            ...b,
            type: nextType,
            text: "",
            ...(nextType === "checklist" ? { checked: false } : {}),
          }
        : b,
    );
    updateBlocks(next);
    setSlashBlockId(null);
    setSlashFilter("");
  };

  const handleBlockKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    block: FinanceBlock,
    index: number,
  ) => {
    if (slashBlockId === block.id && event.key === "Escape") {
      event.preventDefault();
      setSlashBlockId(null);
      return;
    }
    if (slashBlockId === block.id && event.key === "Enter") {
      const match = SLASH_COMMANDS.find(
        (item) => item.cmd.startsWith(slashFilter) || item.label.toLowerCase().includes(slashFilter.slice(1)),
      );
      if (match) {
        event.preventDefault();
        applySlashCommand(block.id, match.type);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && block.type === "checklist") {
      event.preventDefault();
      const newBlock: FinanceBlock = { id: makeId("blk"), type: "checklist", text: "", checked: false };
      const next = [...task.blocks];
      next.splice(index + 1, 0, newBlock);
      updateBlocks(next);
      return;
    }
    if (event.key === "Backspace" && block.text === "" && task.blocks.length > 1) {
      event.preventDefault();
      updateBlocks(task.blocks.filter((b) => b.id !== block.id));
    }
  };

  const appendBlock = (type: FinanceBlockType) => {
    const created: FinanceBlock =
      type === "checklist"
        ? { id: makeId("blk"), type: "checklist", text: "", checked: false }
        : { id: makeId("blk"), type: "paragraph", text: "" };
    updateBlocks([...task.blocks, created]);
  };

  const handleRunBreakdownAi = async () => {
    setAiLoading(true);
    try {
      const result = await requestBreakdownAi(task);
      setPreviewItems(result.data.subtasks.map((item) => ({ ...item, selected: true })));
      setPreviewMeta({
        source: result.source,
        ...(result.notice ? { notice: result.notice } : {}),
      });
      onQuotaChanged();
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyPreview = () => {
    if (!previewItems) return;
    const chosen = previewItems.filter((item) => item.selected);
    if (chosen.length === 0) {
      setPreviewItems(null);
      return;
    }
    const newBlocks: FinanceBlock[] = chosen.map((item) => ({
      id: makeId("blk"),
      type: "checklist",
      text: item.text,
      checked: false,
    }));
    const trimmedExisting = task.blocks.filter(
      (b) => !(b.type === "paragraph" && b.text.trim() === ""),
    );
    updateBlocks([...trimmedExisting, ...newBlocks]);
    setPreviewItems(null);
    setPreviewMeta(null);
  };

  const filteredSlashCommands = SLASH_COMMANDS.filter((item) => {
    const q = slashFilter.trim();
    if (!q || q === "/") return true;
    return item.cmd.includes(q) || item.label.toLowerCase().includes(q.slice(1));
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Detalhes da tarefa financeira"
    >
      <aside className="melfy-sheet-surface animate-ios-sheet flex h-full w-full max-w-xl flex-col overflow-hidden border-l border-border">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border/80 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <span className={`h-2 w-2 rounded-full ${TAG_META[task.tag].dotClass}`} aria-hidden="true" />
            <span>{TAG_META[task.tag].label}</span>
            <span>/</span>
            <span className="truncate">{STATUS_META[task.status].label}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleRunBreakdownAi()}
              disabled={aiLoading}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              )}
              <span>Quebrar com IA</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(task.id);
                onClose();
              }}
              aria-label="Excluir tarefa"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Editable Title */}
          <input
            type="text"
            value={task.title}
            onChange={(e) => onUpdate(task.id, { title: e.target.value })}
            aria-label="Título da tarefa"
            placeholder="Título da tarefa..."
            className="w-full bg-transparent font-display text-xl font-extrabold tracking-tight text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-2xl"
          />

          {/* Fixed Notion-enxuto Properties */}
          <dl className="divide-y divide-border/60 rounded-2xl border border-border/80 bg-background/35 px-4 text-sm">
            <div className="grid grid-cols-[120px_1fr] items-center py-2.5">
              <dt className="text-xs font-medium text-muted-foreground">Status</dt>
              <dd>
                <select
                  aria-label="Status"
                  value={task.status}
                  onChange={(e) =>
                    onUpdate(task.id, { status: e.target.value as FinanceTaskStatus })
                  }
                  className="melfy-select h-8 rounded-lg bg-transparent text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {(["todo", "doing", "done"] as FinanceTaskStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </dd>
            </div>

            <div className="grid grid-cols-[120px_1fr] items-center py-2.5">
              <dt className="text-xs font-medium text-muted-foreground">Tag financeira</dt>
              <dd className="flex flex-wrap gap-1.5">
                {(["conta", "cartao", "meta"] as FinanceTag[]).map((tag) => {
                  const active = task.tag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onUpdate(task.id, { tag })}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-primary/20 text-foreground ring-1 ring-primary/50"
                          : "text-muted-foreground hover:bg-accent"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${TAG_META[tag].dotClass}`} aria-hidden="true" />
                      {TAG_META[tag].label}
                    </button>
                  );
                })}
              </dd>
            </div>

            <div className="grid grid-cols-[120px_1fr] items-center py-2.5">
              <dt className="text-xs font-medium text-muted-foreground">Vencimento</dt>
              <dd>
                <input
                  type="date"
                  aria-label="Data de vencimento"
                  value={task.dueDate}
                  onChange={(e) => onUpdate(task.id, { dueDate: e.target.value })}
                  className="h-8 rounded-lg bg-transparent font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </dd>
            </div>

            <div className="grid grid-cols-[120px_1fr] items-center py-2.5">
              <dt className="text-xs font-medium text-muted-foreground">Recorrência</dt>
              <dd>
                <select
                  aria-label="Recorrência"
                  value={task.recurrence}
                  onChange={(e) =>
                    onUpdate(task.id, { recurrence: e.target.value as FinanceRecurrence })
                  }
                  className="melfy-select h-8 rounded-lg bg-transparent text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {(["none", "weekly", "monthly"] as FinanceRecurrence[]).map((rec) => (
                    <option key={rec} value={rec}>
                      {RECURRENCE_LABELS[rec]}
                    </option>
                  ))}
                </select>
              </dd>
            </div>

            <div className="grid grid-cols-[120px_1fr] items-center py-2.5">
              <dt className="text-xs font-medium text-muted-foreground">Impacto (R$)</dt>
              <dd className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  aria-label="Impacto financeiro estimado"
                  value={task.estimatedImpact || ""}
                  placeholder="0,00"
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value);
                    onUpdate(task.id, {
                      estimatedImpact: Number.isFinite(parsed) ? Math.max(0, parsed) : 0,
                    });
                  }}
                  className="h-8 w-36 rounded-lg bg-transparent font-mono text-xs font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring tabular-nums"
                />
                {task.estimatedImpact > 0 && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatBRL(task.estimatedImpact)}
                  </span>
                )}
              </dd>
            </div>
          </dl>

          {/* Shortcut to launch into ledger if tag === "conta" and done */}
          {task.tag === "conta" && task.status === "done" && !task.ledgerEntryId && (
            <button
              type="button"
              onClick={() => onRequestLedgerFromTask(task)}
              className="flex w-full items-center justify-between rounded-2xl border border-primary/35 bg-primary/10 px-4 py-3 text-left text-xs font-semibold text-foreground hover:bg-primary/15"
            >
              <span className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-primary" aria-hidden="true" />
                Lançar {task.estimatedImpact > 0 ? formatBRL(task.estimatedImpact) : "esta conta"} no extrato
              </span>
              <span className="text-primary">Revisar →</span>
            </button>
          )}

          {/* Inline AI Breakdown Preview with Checkboxes */}
          {previewItems && (
            <section
              aria-label="Sugestão de subtarefas pela IA"
              className="space-y-3 rounded-2xl border border-primary/40 bg-primary/8 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-foreground">
                    Subtarefas sugeridas{" "}
                    <span className="font-normal text-muted-foreground">
                      ({previewMeta?.source === "ai" ? "IA Gemini" : "Heurística local"})
                    </span>
                  </p>
                  {previewMeta?.notice && (
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{previewMeta.notice}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewItems(null)}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Descartar
                </button>
              </div>

              <div className="space-y-2">
                {previewItems.map((item, idx) => (
                  <label
                    key={`${item.text}_${idx}`}
                    className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-background/55 px-3 py-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={() =>
                        setPreviewItems((prev) =>
                          prev
                            ? prev.map((entry, i) =>
                                i === idx ? { ...entry, selected: !entry.selected } : entry,
                              )
                            : null,
                        )
                      }
                      className="mt-0.5 accent-emerald-500"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium text-foreground">{item.text}</span>
                      <span className="block text-[11px] text-muted-foreground">{item.rationale}</span>
                    </span>
                  </label>
                ))}
              </div>

              <button
                type="button"
                onClick={handleApplyPreview}
                className="melfy-sheet-cta min-h-[40px] w-full text-xs"
              >
                Inserir {previewItems.filter((i) => i.selected).length} subtarefa(s) selecionada(s)
              </button>
            </section>
          )}

          {/* Lightweight Block Editor with "/" Command Menu */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Notas e checklist
              </h3>
              <span className="text-[11px] text-muted-foreground">
                Digite <kbd className="rounded border border-border px-1 font-mono text-[10px]">/</kbd> para comandos
              </span>
            </div>

            <div className="space-y-1.5">
              {task.blocks.map((block, index) => (
                <div key={block.id} className="relative group flex items-start gap-2">
                  {block.type === "checklist" ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          updateBlocks(
                            task.blocks.map((b) =>
                              b.id === block.id ? { ...b, checked: !b.checked } : b,
                            ),
                          )
                        }
                        aria-label={block.checked ? "Desmarcar item" : "Marcar item"}
                        className={`mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                          block.checked
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/50 hover:border-primary"
                        }`}
                      >
                        {block.checked && <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />}
                      </button>
                      <input
                        type="text"
                        value={block.text}
                        onChange={(e) => handleBlockTextChange(block.id, e.target.value)}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                        placeholder="Item de checklist (ou /nota)..."
                        className={`h-8 flex-1 bg-transparent text-sm focus:outline-none ${
                          block.checked ? "line-through text-muted-foreground" : "text-foreground"
                        }`}
                      />
                    </>
                  ) : (
                    <textarea
                      rows={Math.max(1, Math.ceil((block.text.length + 1) / 56))}
                      value={block.text}
                      onChange={(e) => handleBlockTextChange(block.id, e.target.value)}
                      onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                      placeholder="Escreva uma nota ou digite / para /checklist..."
                      className="min-h-[32px] w-full resize-none bg-transparent py-1 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
                    />
                  )}

                  {task.blocks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => updateBlocks(task.blocks.filter((b) => b.id !== block.id))}
                      aria-label="Remover bloco"
                      className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  {/* Slash Command Popover */}
                  {slashBlockId === block.id && (
                    <div className="liquid-island absolute left-0 top-9 z-20 w-60 rounded-xl p-1.5 shadow-lg">
                      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                        Comandos rápidos
                      </p>
                      {filteredSlashCommands.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => applySlashCommand(block.id, item.type)}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/10"
                        >
                          {item.type === "checklist" ? (
                            <CheckSquare className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          )}
                          <span>
                            <span className="block font-semibold text-white">{item.cmd}</span>
                            <span className="block text-[10px] text-white/65">{item.desc}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => appendBlock("checklist")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Checklist
              </button>
              <button
                type="button"
                onClick={() => appendBlock("paragraph")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Nota
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
