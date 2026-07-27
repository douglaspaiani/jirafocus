function authHeaders() {
  const token = Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
  return { Authorization: `Basic ${token}`, Accept: "*/*" };
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^\d+$/.test(id)) {
    return Response.json({ error: "Identificador de anexo inválido." }, { status: 400 });
  }
  if (!process.env.JIRA_BASE_URL || !process.env.JIRA_EMAIL || !process.env.JIRA_API_TOKEN) {
    return Response.json({ error: "Jira não configurado." }, { status: 503 });
  }

  const base = process.env.JIRA_BASE_URL.replace(/\/$/, "");
  const response = await fetch(`${base}/rest/api/3/attachment/content/${id}`, {
    headers: authHeaders(),
    cache: "no-store"
  });
  if (!response.ok || !response.body) {
    return Response.json({ error: "Não foi possível carregar o anexo." }, { status: response.status || 502 });
  }

  const headers = new Headers();
  headers.set("Content-Type", response.headers.get("content-type") || "application/octet-stream");
  headers.set("Content-Disposition", "inline");
  headers.set("Cache-Control", "private, no-store");
  const length = response.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(response.body, { status: 200, headers });
}
