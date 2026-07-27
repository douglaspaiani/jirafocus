import { getImplementationMetadata, updateImplementation } from "@/lib/jira";

export async function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    return Response.json(await getImplementationMetadata(key));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Não foi possível carregar a classificação do bug." },
      { status: 502 }
    );
  }
}

export async function PUT(request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const body = await request.json();
    if (typeof body.implementation !== "string" || (body.bugClassificationId !== null && typeof body.bugClassificationId !== "string") || (body.causedByTaskKey !== null && typeof body.causedByTaskKey !== "string")) {
      return Response.json({ error: "Conteúdo de implementação inválido." }, { status: 400 });
    }
    return Response.json(await updateImplementation(key, body.implementation, body.implementationAdf, body.bugClassificationId, body.causedByTaskKey));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível salvar a implementação.";
    return Response.json({ error: message }, { status: message.startsWith("Somente") ? 403 : 502 });
  }
}
