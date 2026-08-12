import { getTaskByKey, getTaskBranches } from "@/lib/jira";

function normalize(value: string | undefined) {
  return value?.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") ?? "";
}

function createHotfixBranchName(key: string, title: string) {
  const taskKey = key.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]*-\d+$/.test(taskKey)) throw new Error("A chave da task não é válida para uma branch.");
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) throw new Error("O título da task não possui caracteres válidos para uma branch.");
  const branch = `hotfix/${taskKey}-${slug}`;
  if (branch.length > 240) throw new Error("O título completo da task ultrapassa o limite de 240 caracteres da branch.");
  return branch;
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
    return Response.json({ branch: createHotfixBranchName(task.key, task.title) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao gerar nome da branch." }, { status: 502 });
  }
}
