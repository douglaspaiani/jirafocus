import { createProjectHotfixBranch } from "@/lib/gitProject";
import { getTaskBranches, getTaskByKey } from "@/lib/jira";

function normalize(value: string | undefined) {
  return value?.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") ?? "";
}

export async function POST(request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const body = await request.json();
    if (typeof body.branch !== "string") return Response.json({ error: "Nome da branch não informado." }, { status: 400 });
    const task = await getTaskByKey(key);
    const inProgress = new Set([
      process.env.JIRA_IN_PROGRESS_STATUS || "Em andamento",
      process.env.JIRA_IN_PROGRESS_HISTORY_STATUS || "In Progress"
    ].map(normalize));
    if (!inProgress.has(normalize(task.status))) return Response.json({ error: "A task não está mais em andamento." }, { status: 409 });
    if ((await getTaskBranches(key)).length > 0) return Response.json({ error: "A task já possui uma branch vinculada no Jira." }, { status: 409 });
    return Response.json(await createProjectHotfixBranch(body.branch));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao criar branch." }, { status: 500 });
  }
}
