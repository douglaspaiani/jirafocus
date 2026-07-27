import { replyToComment } from "@/lib/jira";

export async function POST(request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const body = await request.json();
    if (typeof body.text !== "string" || typeof body.replyTo?.id !== "string" || typeof body.replyTo?.author !== "string") {
      return Response.json({ error: "Dados da resposta inválidos." }, { status: 400 });
    }
    return Response.json(await replyToComment(key, body.text, body.replyTo));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Não foi possível responder ao comentário." },
      { status: 502 }
    );
  }
}
