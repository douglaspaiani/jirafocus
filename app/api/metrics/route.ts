import { getMonthlyMetrics } from "@/lib/metrics";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const now = new Date();
    const month = url.searchParams.get("month") || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const scope = url.searchParams.get("scope") === "team" ? "team" : "individual";
    const sprint = url.searchParams.get("sprint") || undefined;
    return Response.json(await getMonthlyMetrics(month, scope, sprint));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Não foi possível carregar as métricas." },
      { status: 502 }
    );
  }
}
