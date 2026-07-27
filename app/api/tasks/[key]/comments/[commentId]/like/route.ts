import { likeComment } from "@/lib/jira";

export async function POST(
  _request: Request,
  context: { params: Promise<{ key: string; commentId: string }> }
) {
  try {
    const { key, commentId } = await context.params;
    if (!key || !commentId) {
      return Response.json({ error: "Comentário inválido." }, { status: 400 });
    }
    return Response.json(await likeComment(key, commentId));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Não foi possível curtir o comentário." },
      { status: 502 }
    );
  }
}
