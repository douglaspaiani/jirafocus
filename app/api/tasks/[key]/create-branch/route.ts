import { createProjectHotfixBranch } from "@/lib/gitProject";
import { getTaskBranches, getTaskByKey } from "@/lib/jira";

function normalize(value: string | undefined) {
  return value?.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") ?? "";
}

function createHotfixBranchName(key: string, title: string) {
  const taskKey = key.trim().toUpperCase();
  const slug = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!/^[A-Z][A-Z0-9]*-\d+$/.test(taskKey) || !slug) throw new Error("Não foi possível gerar um nome de branch válido para a task.");
  const prefix = `hotfix/${taskKey}-`;
  const availableLength = 240 - prefix.length;
  const limitedSlug = slug.slice(0, availableLength).replace(/-+$/g, "");
  if (!limitedSlug) throw new Error("O título da task não possui caracteres válidos para a branch.");
  return `${prefix}${limitedSlug}`;
}

export async function POST(_request: Request, context: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await context.params;
    const task = await getTaskByKey(key);
    const inProgress = new Set([
      process.env.JIRA_IN_PROGRESS_STATUS || "Em andamento",
      process.env.JIRA_IN_PROGRESS_HISTORY_STATUS || "In Progress"
    ].map(normalize));
    if (!inProgress.has(normalize(task.status))) return Response.json({ error: "A task não está mais em andamento." }, { status: 409 });
    if ((await getTaskBranches(key)).length > 0) return Response.json({ error: "A task já possui uma branch vinculada no Jira." }, { status: 409 });
    return Response.json(await createProjectHotfixBranch(createHotfixBranchName(task.key, task.title)));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao criar branch." }, { status: 500 });
  }
}
