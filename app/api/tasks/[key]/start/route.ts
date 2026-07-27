import { moveToInProgress } from "@/lib/jira";

export async function POST(_: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    return Response.json(await moveToInProgress(key));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao mover tarefa." }, { status: 502 });
  }
}
