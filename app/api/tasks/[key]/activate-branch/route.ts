import { activateProjectBranch } from "@/lib/gitProject";
import { getTaskBranches } from "@/lib/jira";

export async function POST(request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const body = await request.json();
    if (typeof body.branch !== "string") throw new Error("Informe a branch que deve ser ativada.");
    const branches = await getTaskBranches(key);
    if (!branches.some((branch) => branch.name === body.branch)) {
      return Response.json({ error: "A branch informada não está vinculada a esta task no Jira." }, { status: 400 });
    }
    return Response.json(await activateProjectBranch(body.branch));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao alterar a branch do projeto." },
      { status: 500 }
    );
  }
}
