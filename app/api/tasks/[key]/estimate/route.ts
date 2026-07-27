import { saveOriginalEstimate } from "@/lib/jira";

export async function POST(request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const body = await request.json();
    if (typeof body.originalEstimate !== "string") {
      return Response.json({ error: "Tempo estimado inválido." }, { status: 400 });
    }
    return Response.json(await saveOriginalEstimate(key, body.originalEstimate));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao salvar o tempo estimado." },
      { status: 502 }
    );
  }
}
