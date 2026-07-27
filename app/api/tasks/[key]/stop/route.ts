import { moveToTodo } from "@/lib/jira";

export async function POST(_request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    return Response.json(await moveToTodo(key));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao retornar a tarefa para TODO." },
      { status: 502 }
    );
  }
}
