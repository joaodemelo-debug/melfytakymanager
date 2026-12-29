import { createFileRoute } from "@tanstack/react-router";
import { getGeminiClient } from "@/lib/gemini.server";
import type { FinanceAiAction, FinanceTag, FinanceTask } from "@/lib/finance-types";

interface FinanceAiRequestBody {
  action: FinanceAiAction;
  today?: string;
  task?: Pick<FinanceTask, "id" | "title" | "tag" | "estimatedImpact" | "dueDate" | "recurrence">;
  tasks?: Array<Pick<FinanceTask, "id" | "title" | "status" | "tag" | "estimatedImpact" | "dueDate" | "recurrence">>;
  alertsSummary?: string;
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function parseStrictJson(raw: string | undefined): unknown {
  if (!raw) {
    throw new Error("EMPTY_AI_RESPONSE");
  }
  return JSON.parse(stripMarkdownFences(raw));
}

export const Route = createFileRoute("/api/ai/finance-tasks")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as FinanceAiRequestBody;
          if (!body || !body.action) {
            return Response.json(
              { error: "Ação de IA não informada." },
              { status: 400 },
            );
          }

          const ai = getGeminiClient();
          const today = body.today || new Date().toISOString().slice(0, 10);

          if (body.action === "breakdown") {
            const task = body.task;
            if (!task || !task.title?.trim()) {
              return Response.json(
                { error: "Informe o título da tarefa para quebrar em subtarefas." },
                { status: 400 },
              );
            }

            const interaction = await ai.interactions.create({
              model: "gemini-helium",
              store: false,
              system_instruction:
                "Você é um assistente de organização financeira pessoal em português (PT-BR). Dada uma tarefa financeira, seu impacto estimado e tag, retorne estritamente JSON válido sem markdown com 3 a 5 subtarefas de checklist curtas, concretas e acionáveis (ex.: conferir fatura, separar valor, negociar taxa, pagar, registrar no extrato).",
              input: JSON.stringify({
                titulo: task.title.slice(0, 160),
                tag: task.tag,
                impactoFinanceiroBRL: task.estimatedImpact,
                vencimento: task.dueDate,
                recorrencia: task.recurrence,
              }),
              generation_config: { thinking_level: "low" },
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: {
                  type: "object",
                  properties: {
                    subtasks: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          text: { type: "string", description: "Item curto e acionável de checklist." },
                          rationale: { type: "string", description: "Motivo breve em até 12 palavras." },
                        },
                        required: ["text", "rationale"],
                      },
                    },
                  },
                  required: ["subtasks"],
                },
              },
            });

            const parsed = parseStrictJson(interaction.output_text);
            return Response.json(parsed);
          }

          if (body.action === "prioritize") {
            const openTasks = (body.tasks ?? [])
              .filter((t) => t.status !== "done")
              .slice(0, 40);

            if (openTasks.length === 0) {
              return Response.json({
                headline: "Nenhuma tarefa pendente para priorizar hoje.",
                orderedTaskIds: [],
                items: [],
              });
            }

            const interaction = await ai.interactions.create({
              model: "gemini-helium",
              store: false,
              system_instruction:
                "Você é um especialista em organização financeira pessoal em português (PT-BR). Analise as tarefas pendentes e retorne estritamente JSON válido sem markdown ordenando-as para o foco de hoje: priorize primeiro o que evita multa/juros (contas vencidas ou vencendo hoje/amanhã e cartões), depois tarefas de maior impacto financeiro e por fim o que destrava metas. Inclua apenas taskIds que existam na entrada.",
              input: JSON.stringify({
                hoje: today,
                tarefasAbertas: openTasks,
              }),
              generation_config: { thinking_level: "low" },
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: {
                  type: "object",
                  properties: {
                    headline: { type: "string", description: "Resumo direto do foco do dia em 1 frase." },
                    orderedTaskIds: {
                      type: "array",
                      items: { type: "string" },
                      description: "Lista com os taskIds em ordem recomendada de execução.",
                    },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          taskId: { type: "string" },
                          title: { type: "string" },
                          reason: { type: "string", description: "Por que fazer nesta ordem." },
                          priorityRank: { type: "integer" },
                          suggestedAction: { type: "string", description: "Próximo passo rápido." },
                        },
                        required: ["taskId", "title", "reason", "priorityRank", "suggestedAction"],
                      },
                    },
                  },
                  required: ["headline", "orderedTaskIds", "items"],
                },
              },
            });

            const parsed = parseStrictJson(interaction.output_text);
            return Response.json(parsed);
          }

          if (body.action === "from_alerts") {
            const alerts = (body.alertsSummary ?? "").trim();
            if (!alerts) {
              return Response.json(
                { error: "Descreva os alertas financeiros para gerar tarefas." },
                { status: 400 },
              );
            }

            const interaction = await ai.interactions.create({
              model: "gemini-helium",
              store: false,
              system_instruction:
                "Você é um assistente de planejamento financeiro em português (PT-BR). A partir de um resumo de alertas financeiros (ex.: orçamento estourando, fatura próxima, meta atrasada), retorne estritamente JSON válido sem markdown sugerindo 2 a 5 tarefas objetivas com tag ('conta' | 'meta' | 'cartao'), vencimento no formato YYYY-MM-DD (a partir de hoje), impacto financeiro numérico estimado em BRL e recorrência ('none' | 'weekly' | 'monthly').",
              input: JSON.stringify({
                hoje: today,
                alertas: alerts.slice(0, 1200),
              }),
              generation_config: { thinking_level: "low" },
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: {
                  type: "object",
                  properties: {
                    summary: { type: "string", description: "Diagnóstico curto em 1 frase." },
                    tasks: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          title: { type: "string" },
                          tag: { type: "string", enum: ["conta", "meta", "cartao"] },
                          dueDate: { type: "string", description: "YYYY-MM-DD" },
                          estimatedImpact: { type: "number" },
                          recurrence: { type: "string", enum: ["none", "weekly", "monthly"] },
                          reason: { type: "string" },
                        },
                        required: ["title", "tag", "dueDate", "estimatedImpact", "recurrence", "reason"],
                      },
                    },
                  },
                  required: ["summary", "tasks"],
                },
              },
            });

            const parsed = parseStrictJson(interaction.output_text);
            return Response.json(parsed);
          }

          if (body.action === "suggest_ledger") {
            const task = body.task;
            if (!task || !task.title?.trim()) {
              return Response.json(
                { error: "Tarefa inválida para sugerir lançamento." },
                { status: 400 },
              );
            }
            const allowedTag: FinanceTag =
              task.tag === "conta" || task.tag === "cartao" || task.tag === "meta"
                ? task.tag
                : "conta";

            const interaction = await ai.interactions.create({
              model: "gemini-helium",
              store: false,
              system_instruction:
                "Você é um assistente de lançamento financeiro em português (PT-BR). Dada uma tarefa concluída, retorne estritamente JSON válido sem markdown sugerindo os dados limpos para criar o lançamento correspondente no extrato.",
              input: JSON.stringify({
                hoje: today,
                titulo: task.title.slice(0, 160),
                tag: allowedTag,
                impactoEstimadoBRL: task.estimatedImpact,
                vencimento: task.dueDate,
              }),
              generation_config: { thinking_level: "low" },
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: {
                  type: "object",
                  properties: {
                    description: { type: "string", description: "Descrição limpa para o extrato." },
                    amount: { type: "number" },
                    category: { type: "string", enum: ["conta", "meta", "cartao"] },
                    date: { type: "string", description: "YYYY-MM-DD" },
                    note: { type: "string", description: "Observação breve sobre o lançamento." },
                  },
                  required: ["description", "amount", "category", "date", "note"],
                },
              },
            });

            const parsed = parseStrictJson(interaction.output_text);
            return Response.json(parsed);
          }

          return Response.json({ error: "Ação de IA desconhecida." }, { status: 400 });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (message === "GEMINI_API_KEY_MISSING") {
            return Response.json(
              { error: "GEMINI_API_KEY não configurada no servidor." },
              { status: 503 },
            );
          }
          if (message.includes("429") || message.toLowerCase().includes("quota")) {
            return Response.json(
              { error: "Limite temporário da API de IA atingido." },
              { status: 429 },
            );
          }
          console.error("Finance AI route error:", message);
          return Response.json(
            { error: "Falha ao consultar a IA no momento." },
            { status: 502 },
          );
        }
      },
    },
  },
});
