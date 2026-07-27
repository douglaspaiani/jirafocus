import { generateTaskPrompt } from "@/lib/openrouter";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { title?: unknown; description?: unknown };
    if (typeof body.title !== "string" || !body.title.trim()) {
      return Response.json({ error: "O título da task é obrigatório." }, { status: 400 });
    }
    if (body.title.length > 500 || (typeof body.description === "string" && body.description.length > 20000)) {
      return Response.json({ error: "Título ou descrição excede o limite permitido." }, { status: 400 });
    }
    const prompt = await generateTaskPrompt(
      body.title.trim(),
      typeof body.description === "string" ? body.description.trim() : ""
    );
    return Response.json({ prompt });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao gerar prompt." },
      { status: 502 }
    );
  }
}
