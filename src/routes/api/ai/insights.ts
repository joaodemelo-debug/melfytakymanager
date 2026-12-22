import { createFileRoute } from "@tanstack/react-router";
import { getGeminiClient } from "@/lib/gemini.server";

interface InsightPayload {
  mode: "analytics" | "whatsapp_report" | "smart_prioritize";
  displayName?: string;
  stats: {
    total: number;
    done: number;
    pending: number;
    inProgress: number;
    overdue: number;
    completionRate: number;
    byCategory: Array<{ label: string; count: number; done: number }>;
    byPriority: Array<{ label: string; count: number; done: number }>;
  };
  sampleTasks: Array<{
    title: string;
    category: string;
    priority: string;
    status: string;
    dueDate: string;
  }>;
}

export const Route = createFileRoute("/api/ai/insights")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as InsightPayload;
          if (!body || !body.stats || !body.mode) {
            return Response.json(
              { error: "Dados insuficientes para gerar análise." },
              { status: 400 },
            );
          }

          const ai = getGeminiClient();
          const compactTasks = (body.sampleTasks ?? []).slice(0, 30);

          if (body.mode === "whatsapp_report") {
            const interaction = await ai.interactions.create({
              model: "gemini-helium",
              store: false,
              system_instruction:
                "Você é um assistente de produtividade em português (PT-BR). Gere um relatório semanal conciso, elegante e pronto para enviar no WhatsApp (use formatação *negrito* do WhatsApp, listas curtas com • e no máximo 2 emojis sutis no total). Destaque taxa de conclusão, categoria mais forte, tarefas atrasadas e 3 recomendações práticas para a próxima semana. Seja direto e objetivo (máximo 1400 caracteres).",
              input: JSON.stringify({
                usuario: body.displayName || "Usuário",
                estatisticas: body.stats,
                tarefasRecentes: compactTasks,
              }),
              generation_config: { thinking_level: "low" },
            });

            const text = interaction.output_text?.trim();
            if (!text) {
              return Response.json(
                { error: "A IA não retornou conteúdo para o relatório." },
                { status: 502 },
              );
            }
            return Response.json({ reportText: text });
          }

          if (body.mode === "smart_prioritize") {
            const interaction = await ai.interactions.create({
              model: "gemini-helium",
              store: false,
              system_instruction:
                "Você é um especialista em foco e priorização em português (PT-BR). Retorne JSON estruturado com as 3 tarefas pendentes mais críticas para executar primeiro hoje, explicando brevemente o motivo de cada uma e uma sugestão de bloco de tempo.",
              input: JSON.stringify({
                estatisticas: body.stats,
                tarefas: compactTasks.filter((t) => t.status !== "done"),
              }),
              generation_config: { thinking_level: "low" },
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: {
                  type: "object",
                  properties: {
                    headline: { type: "string" },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          title: { type: "string" },
                          reason: { type: "string" },
                          suggestedBlock: { type: "string" },
                        },
                        required: ["title", "reason", "suggestedBlock"],
                      },
                    },
                  },
                  required: ["headline", "items"],
                },
              },
            });

            const raw = interaction.output_text?.trim();
            if (!raw) {
              return Response.json(
                { error: "Resposta vazia da IA ao priorizar tarefas." },
                { status: 502 },
              );
            }
            return Response.json(JSON.parse(raw));
          }

          // Default: analytics insights
          const interaction = await ai.interactions.create({
            model: "gemini-helium",
            store: false,
            system_instruction:
              "Você é um analista de produtividade pessoal em português (PT-BR). Analise os dados reais do usuário e retorne JSON objetivo com diagnóstico claro, principal gargalo, 3 ações práticas para melhorar a taxa de conclusão e uma meta sugerida para a semana.",
            input: JSON.stringify({
              usuario: body.displayName || "Usuário",
              estatisticas: body.stats,
              tarefas: compactTasks,
            }),
            generation_config: { thinking_level: "low" },
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  summary: { type: "string", description: "Resumo executivo em 2 frases." },
                  strength: { type: "string", description: "Principal ponto positivo detectado." },
                  bottleneck: { type: "string", description: "Principal risco ou gargalo atual." },
                  recommendations: {
                    type: "array",
                    items: { type: "string" },
                    description: "Exatamente 3 ações objetivas.",
                  },
                  weeklyGoal: { type: "string", description: "Meta prática para os próximos 7 dias." },
                },
                required: ["summary", "strength", "bottleneck", "recommendations", "weeklyGoal"],
              },
            },
          });

          const raw = interaction.output_text?.trim();
          if (!raw) {
            return Response.json(
              { error: "A IA não retornou insights no momento." },
              { status: 502 },
            );
          }
          return Response.json(JSON.parse(raw));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (message === "GEMINI_API_KEY_MISSING") {
            return Response.json(
              {
                error:
                  "A chave de IA (GEMINI_API_KEY) ainda não está configurada no ambiente. Adicione-a em Settings > Secrets para ativar os insights inteligentes.",
              },
              { status: 503 },
            );
          }
          console.error("AI insights error:", message);
          return Response.json(
            {
              error: "Não foi possível consultar a IA agora. Tente novamente em instantes.",
            },
            { status: 500 },
          );
        }
      },
    },
  },
});
