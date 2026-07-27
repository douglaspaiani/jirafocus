import { getDashboardTasks } from "@/lib/jira";

export async function GET() {
  try {
    return Response.json(await getDashboardTasks());
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao consultar Jira." }, { status: 502 });
  }
}
