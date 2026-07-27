import { searchLinkableIssues } from "@/lib/jira";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    return Response.json(await searchLinkableIssues(
      url.searchParams.get("q") || "",
      url.searchParams.get("current") || undefined
    ));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Não foi possível buscar as tasks." },
      { status: 502 }
    );
  }
}
