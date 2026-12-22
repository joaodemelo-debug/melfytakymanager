import { useEffect, useState } from "react";
import { Loader2, Trash2, X } from "lucide-react";
import {
  BLUEPRINT_LIMITS,
  PROJECT_COLORS,
  type ProjectColor,
  type ProjectRecord,
} from "@/lib/tasky-types";
import type { ProjectInput } from "@/lib/tasky-data";

interface ProjectEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingProject: ProjectRecord | null;
  onSave: (input: ProjectInput, editingProjectId: string | null) => Promise<void>;
  onDelete?: (project: ProjectRecord) => Promise<void>;
}

const COLOR_KEYS: ProjectColor[] = ["blue", "emerald", "amber", "rose", "violet", "slate"];

export function ProjectEditorDialog({
  open,
  onOpenChange,
  editingProject,
  onSave,
  onDelete,
}: ProjectEditorDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<ProjectColor>("blue");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setError("");
    if (editingProject) {
      setName(editingProject.name);
      setDescription(editingProject.description);
      setColor(editingProject.color);
    } else {
      setName("");
      setDescription("");
      setColor("blue");
    }
  }, [open, editingProject]);

  if (!open) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Informe um nome para o projeto.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(
        {
          name: cleanName.slice(0, BLUEPRINT_LIMITS.PROJECT_NAME_MAX),
          description: description.trim().slice(0, BLUEPRINT_LIMITS.PROJECT_DESC_MAX),
          color,
        },
        editingProject?.id ?? null,
      );
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o projeto.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingProject || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingProject);
      onOpenChange(false);
    } catch {
      setError("Não foi possível excluir o projeto.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] md:items-center md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label={editingProject ? "Editar projeto" : "Novo projeto"}
    >
      <div className="w-full overflow-hidden rounded-t-3xl border border-border bg-card text-card-foreground shadow-xl md:max-w-md md:rounded-2xl">
        <div className="flex justify-center pt-3 md:hidden" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </div>

        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="font-display text-base font-semibold text-foreground">
            {editingProject ? "Editar projeto" : "Novo projeto"}
          </h2>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Fechar"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label htmlFor="proj-name" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              Nome do projeto
            </label>
            <input
              id="proj-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.PROJECT_NAME_MAX}
              placeholder="Ex.: Trabalho, Casa, Estudos"
              autoFocus
              className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div>
            <label htmlFor="proj-desc" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              Descrição (opcional)
            </label>
            <textarea
              id="proj-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.PROJECT_DESC_MAX}
              placeholder="Objetivo ou escopo deste projeto..."
              className="w-full resize-none rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div>
            <span className="mb-2 block text-xs font-medium text-muted-foreground">Cor</span>
            <div className="grid grid-cols-3 gap-2">
              {COLOR_KEYS.map((key) => {
                const tone = PROJECT_COLORS[key];
                const active = color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColor(key)}
                    className={`flex min-h-[40px] items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${tone.dot}`} aria-hidden="true" />
                    {tone.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border pt-4 pb-safe">
            <div>
              {editingProject && onDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDelete()}
                      className="min-h-[40px] rounded-lg bg-destructive px-3 text-xs font-medium text-destructive-foreground"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[40px] px-2 text-xs text-muted-foreground"
                    >
                      Não
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Excluir
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="min-h-[44px] rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-accent"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Salvar
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
