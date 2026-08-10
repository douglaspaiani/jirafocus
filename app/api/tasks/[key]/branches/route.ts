import { getTaskBranches } from "@/lib/jira";
import { getActiveProjectBranch } from "@/lib/gitProject";

export async function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const [branches, activeBranch] = await Promise.all([
      getTaskBranches(key),
      getActiveProjectBranch().catch(() => "")
    ]);
    return Response.json({ branches, activeBranch });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao consultar branches da task." },
      { status: 500 }
    );
  }
}
