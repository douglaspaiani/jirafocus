import { getTaskByKey, getTaskBranches } from "@/lib/jira";
import { generateTaskBranchName } from "@/lib/openrouter";

function normalize(value: string | undefined) {
  return value?.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") ?? "";
}

export async function POST(_request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const task = await getTaskByKey(key);
    const inProgress = new Set([
      process.env.JIRA_IN_PROGRESS_STATUS || "Em andamento",
      process.env.JIRA_IN_PROGRESS_HISTORY_STATUS || "In Progress"
    ].map(normalize));
    if (!inProgress.has(normalize(task.status))) {
      return Response.json({ error: "Somente tasks em andamento podem criar uma branch." }, { status: 409 });
    }
    if ((await getTaskBranches(key)).length > 0) {
      return Response.json({ error: "Esta task já possui uma branch vinculada no Jira." }, { status: 409 });
    }
    return Response.json({ branch: await generateTaskBranchName(task.title) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao gerar nome da branch." }, { status: 502 });
  }
}
