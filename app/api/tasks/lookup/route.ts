import { getTaskByKey } from "@/lib/jira";

export async function GET(request: Request) {
  try {
    const key = new URL(request.url).searchParams.get("key") || "";
    return Response.json({ task: await getTaskByKey(key) });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Não foi possível consultar a task." },
      { status: 404 }
    );
  }
}
