import { finishWithTimeTracking } from "@/lib/jira";

export async function POST(request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const body = await request.json();
    if (typeof body.originalEstimate !== "string" || typeof body.timeSpent !== "string" || (body.bugClassificationId !== null && typeof body.bugClassificationId !== "string")) {
      return Response.json({ error: "Dados de controle de tempo inválidos." }, { status: 400 });
    }
    return Response.json(await finishWithTimeTracking(key, body.originalEstimate, body.timeSpent, body.bugClassificationId));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao finalizar a tarefa." },
      { status: 502 }
    );
  }
}
