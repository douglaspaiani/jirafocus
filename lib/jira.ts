import type { InProgressTask, JiraTask, JiraWorkActivity, TaskStatusOverview } from "./types";

const mockTasks: JiraTask[] = [
  { id: "10001", key: "WEB-142", title: "Corrigir validação do formulário de checkout", description: "O campo CEP permite caracteres inválidos e a mensagem de erro não é exibida no mobile.", priority: "Alta", type: "Bug", assignee: "Você" },
  { id: "10002", key: "WEB-139", title: "Adicionar paginação ao histórico de pedidos", description: "Implementar paginação no servidor com 20 pedidos por página e manter os filtros ativos.", priority: "Média", type: "Tarefa", assignee: "Você" },
  { id: "10003", key: "WEB-131", title: "Atualizar estados vazios do dashboard", description: "Aplicar os novos textos e ícones definidos pelo time de produto.", priority: "Baixa", type: "Melhoria", assignee: "Você" }
];

const mockInProgressTasks: InProgressTask[] = [
  { id: "10000", key: "WEB-145", title: "Ajustar integração de pagamentos", description: "Revisar o tratamento de retorno do gateway e corrigir o estado exibido ao usuário.", priority: "Alta", type: "Bug", assignee: "Você", startedAt: new Date(new Date().setHours(9, 15, 0, 0)).getTime() }
];

function configured() {
  return Boolean(process.env.JIRA_BASE_URL && process.env.JIRA_EMAIL && process.env.JIRA_API_TOKEN);
}

function authHeaders() {
  const token = Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
  return { Authorization: `Basic ${token}`, Accept: "application/json", "Content-Type": "application/json" };
}

function textFromAdf(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const value = node as { type?: string; text?: string; content?: unknown[]; attrs?: { order?: number; level?: number } };
  if (value.type === "text") return value.text ?? "";
  if (value.type === "hardBreak") return "\n";
  const children = value.content ?? [];
  const inline = () => children.map(textFromAdf).join("");
  if (value.type === "doc") return children.map(textFromAdf).filter(Boolean).join("\n\n");
  if (value.type === "paragraph") return inline();
  if (value.type === "heading") return `${"#".repeat(value.attrs?.level ?? 2)} ${inline()}`;
  if (value.type === "codeBlock") return `\`\`\`\n${inline()}\n\`\`\``;
  if (value.type === "blockquote") {
    return children.map(textFromAdf).join("\n").split("\n").map((line) => `> ${line}`).join("\n");
  }
  if (value.type === "bulletList") {
    return children.map((item) => `• ${textFromAdf(item).replace(/\n+/g, "\n  ")}`).join("\n");
  }
  if (value.type === "orderedList") {
    const start = value.attrs?.order ?? 1;
    return children.map((item, index) => `${start + index}. ${textFromAdf(item).replace(/\n+/g, "\n   ")}`).join("\n");
  }
  if (value.type === "listItem") return children.map(textFromAdf).filter(Boolean).join("\n");
  return inline();
}

function normalizeStatusName(value: unknown) {
  return typeof value === "string" ? value.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") : "";
}

async function jiraError(response: Response) {
  if (response.status === 401) {
    return new Error("Jira recusou as credenciais. Atualize JIRA_EMAIL e JIRA_API_TOKEN no arquivo .env.");
  }
  if (response.status === 403) {
    return new Error("O usuário configurado não tem permissão para consultar este projeto no Jira.");
  }
  return new Error(`Jira respondeu ${response.status}: ${await response.text()}`);
}

function mapIssue(issue: any): JiraTask {
  return {
    id: issue.id, key: issue.key, title: issue.fields.summary,
    description: textFromAdf(issue.fields.description),
    priority: issue.fields.priority?.name ?? "Sem prioridade",
    type: issue.fields.issuetype?.name ?? "Tarefa",
    assignee: issue.fields.assignee?.displayName,
    assigneeAccountId: issue.fields.assignee?.accountId,
    status: issue.fields.status?.name,
    implementation: textFromAdf(issue.fields.customfield_10056),
    implementationAdf: issue.fields.customfield_10056?.type === "doc" ? issue.fields.customfield_10056 : undefined,
    originalEstimate: issue.fields.timetracking?.originalEstimate,
    originalEstimateSeconds: issue.fields.timetracking?.originalEstimateSeconds,
    timeSpent: issue.fields.timetracking?.timeSpent,
    timeSpentSeconds: issue.fields.timetracking?.timeSpentSeconds,
    bugClassification: issue.fields.customfield_10419 ? {
      id: String(issue.fields.customfield_10419.id),
      value: issue.fields.customfield_10419.value
    } : undefined,
    causedByTasks: (issue.fields.issuelinks ?? [])
      .filter((link: any) => normalizeStatusName(link.type?.inward) === "is caused by" && link.inwardIssue)
      .map((link: any) => ({
        key: link.inwardIssue.key,
        title: link.inwardIssue.fields?.summary ?? link.inwardIssue.key,
        status: link.inwardIssue.fields?.status?.name
      })),
    parentTask: issue.fields.parent ? {
      key: issue.fields.parent.key,
      title: issue.fields.parent.fields?.summary ?? issue.fields.parent.key,
      status: issue.fields.parent.fields?.status?.name
    } : undefined,
    rejectedTests: 0,
    rejectedPullRequests: 0,
    comments: (issue.fields.comment?.comments ?? []).map((comment: any) => ({
      id: String(comment.id),
      author: comment.author?.displayName ?? "Usuário do Jira",
      authorAccountId: comment.author?.accountId,
      body: textFromAdf(comment.body),
      created: comment.created
    })),
    attachments: (issue.fields.attachment ?? []).map((attachment: any) => ({
      id: String(attachment.id),
      filename: attachment.filename,
      size: Number(attachment.size ?? 0),
      mimeType: attachment.mimeType ?? "application/octet-stream",
      contentUrl: attachment.content,
      author: attachment.author?.displayName ?? "Usuário do Jira",
      created: attachment.created
    }))
  };
}

async function searchTasks(status: string) {
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const configuredJql = process.env.JIRA_JQL || "assignee = currentUser() ORDER BY priority DESC, updated DESC";
  const response = await fetch(`${base}/rest/api/3/search/jql`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ jql: configuredJql, fields: ["summary", "description", "priority", "issuetype", "assignee", "status", "comment", "attachment", "customfield_10056", "customfield_10419", "timetracking", "issuelinks", "parent"], maxResults: 100 }),
    cache: "no-store"
  });
  if (!response.ok) throw await jiraError(response);
  const data = await response.json();
  const normalizedStatus = status.normalize("NFKC").trim().toLocaleLowerCase("pt-BR");
  return ((data.issues ?? []) as any[]).filter((issue) =>
    issue.fields?.status?.name?.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") === normalizedStatus
  );
}

async function searchRecentTasks() {
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const configuredJql = process.env.JIRA_HISTORY_JQL || process.env.JIRA_JQL || "assignee = currentUser()";
  const orderIndex = configuredJql.search(/\s+ORDER BY/i);
  const filter = orderIndex >= 0 ? configuredJql.slice(0, orderIndex) : configuredJql;
  const response = await fetch(`${base}/rest/api/3/search/jql`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      jql: `${filter} AND updated >= startOfDay("-7d") ORDER BY updated DESC`,
      fields: ["summary", "description", "priority", "issuetype", "assignee", "status", "created", "comment", "attachment", "customfield_10056", "customfield_10419", "timetracking", "issuelinks", "parent"],
      maxResults: 100
    }),
    cache: "no-store"
  });
  if (!response.ok) throw await jiraError(response);
  return ((await response.json()).issues ?? []) as any[];
}

async function searchMyStatusOverview(): Promise<TaskStatusOverview> {
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const configuredJql = process.env.JIRA_JQL || "assignee = currentUser()";
  const orderIndex = configuredJql.search(/\s+ORDER BY/i);
  const scope = (orderIndex >= 0 ? configuredJql.slice(0, orderIndex) : configuredJql).trim();
  const statusNames = {
    blocked: process.env.JIRA_BLOCKED_STATUS || "Impedimentos",
    review: process.env.JIRA_REVIEW_PR_STATUS || "Revisão PR",
    testing: process.env.JIRA_READY_FOR_TEST_STATUS || "Para teste",
    done: process.env.JIRA_DONE_STATUS || "Done"
  };
  const escapedStatuses = [statusNames.blocked, statusNames.review, statusNames.testing]
    .map((status) => `"${status.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(", ");
  const response = await fetch(`${base}/rest/api/3/search/jql`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      jql: `${scope ? `(${scope}) AND ` : "assignee = currentUser() AND "}(status in (${escapedStatuses}) OR statusCategory = Done) ORDER BY updated DESC`,
      fields: ["summary", "description", "priority", "issuetype", "assignee", "status", "parent"],
      maxResults: 100
    }),
    cache: "no-store"
  });
  if (!response.ok) throw await jiraError(response);
  const overview: TaskStatusOverview = { blocked: [], review: [], testing: [], done: [] };
  const normalizedStatuses = Object.fromEntries(
    Object.entries(statusNames).map(([key, value]) => [normalizeStatusName(value), key])
  ) as Record<string, keyof TaskStatusOverview>;
  for (const issue of ((await response.json()).issues ?? []) as any[]) {
    const group = normalizeStatusName(issue.fields?.status?.statusCategory?.key) === "done"
      ? "done"
      : normalizedStatuses[normalizeStatusName(issue.fields?.status?.name)];
    if (group) overview[group].push(mapIssue(issue));
  }
  return overview;
}

async function searchTestingTasks() {
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const configuredJql = process.env.JIRA_TESTING_JQL || process.env.JIRA_JQL || "assignee = currentUser()";
  const orderIndex = configuredJql.search(/\s+ORDER BY/i);
  let scope = (orderIndex >= 0 ? configuredJql.slice(0, orderIndex) : configuredJql).trim();
  scope = scope
    .replace(/\s+AND\s+assignee\s*=\s*currentUser\(\)/gi, "")
    .replace(/^assignee\s*=\s*currentUser\(\)\s+AND\s+/i, "")
    .replace(/^assignee\s*=\s*currentUser\(\)$/i, "")
    .trim();
  const status = (process.env.JIRA_READY_FOR_TEST_STATUS || "Para teste").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const jql = `${scope ? `(${scope}) AND ` : ""}status = "${status}" ORDER BY updated DESC`;
  const [issuesResponse, myselfResponse] = await Promise.all([
    fetch(`${base}/rest/api/3/search/jql`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        jql,
        fields: ["summary", "description", "priority", "issuetype", "assignee", "status", "comment", "attachment", "customfield_10056", "customfield_10419", "timetracking", "issuelinks", "parent"],
        maxResults: 100
      }),
      cache: "no-store"
    }),
    fetch(`${base}/rest/api/3/myself`, { headers: authHeaders(), cache: "no-store" })
  ]);
  if (!issuesResponse.ok) throw await jiraError(issuesResponse);
  if (!myselfResponse.ok) throw new Error("Não foi possível identificar o usuário atual do Jira.");
  const issues = ((await issuesResponse.json()).issues ?? []) as any[];
  return {
    issues,
    testEnvironmentAssignees: await searchTestEnvironmentAssignees(issues.map((issue) => issue.key)),
    currentUserId: String((await myselfResponse.json()).accountId)
  };
}

async function searchTestEnvironmentAssignees(parentKeys: string[]) {
  const assigneesByParent = new Map<string, string>();
  if (parentKeys.length === 0) return assigneesByParent;

  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const parentList = parentKeys
    .map((key) => `"${String(key).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(", ");
  const response = await fetch(`${base}/rest/api/3/search/jql`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      jql: `parent in (${parentList}) ORDER BY updated DESC`,
      fields: ["summary", "assignee", "parent"],
      maxResults: 100
    }),
    cache: "no-store"
  });
  if (!response.ok) throw await jiraError(response);

  const subtasks = ((await response.json()).issues ?? []) as any[];
  for (const subtask of subtasks) {
    const title = normalizeStatusName(subtask.fields?.summary);
    if (!title.includes("ambiente de teste")) continue;
    const parentKey = String(subtask.fields?.parent?.key ?? "");
    if (!parentKey || assigneesByParent.has(parentKey)) continue;
    assigneesByParent.set(parentKey, subtask.fields?.assignee?.displayName ?? "Sem responsável");
  }
  return assigneesByParent;
}

async function searchIssueAssignees(issueKeys: string[]) {
  const assigneesByIssue = new Map<string, string>();
  if (issueKeys.length === 0) return assigneesByIssue;

  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const issueList = [...new Set(issueKeys)]
    .map((key) => `"${String(key).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(", ");
  const response = await fetch(`${base}/rest/api/3/search/jql`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      jql: `key in (${issueList})`,
      fields: ["assignee"],
      maxResults: 100
    }),
    cache: "no-store"
  });
  if (!response.ok) throw await jiraError(response);
  const issues = ((await response.json()).issues ?? []) as any[];
  for (const issue of issues) {
    assigneesByIssue.set(issue.key, issue.fields?.assignee?.displayName ?? "Sem responsável");
  }
  return assigneesByIssue;
}

async function getIssueActivity(issue: any, inProgressStatusIds: Set<string>, currentUserId: string): Promise<JiraWorkActivity> {
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const issueUrl = `${base}/rest/api/3/issue/${encodeURIComponent(issue.key)}`;
  const applicationType = process.env.JIRA_DEV_APPLICATION_TYPE || "bitbucket";
  const [detailResponse, firstChangelogResponse, devStatusResponse] = await Promise.all([
    fetch(`${issueUrl}?fields=status,assignee,created,statuscategorychangedate`, { headers: authHeaders(), cache: "no-store" }),
    fetch(`${issueUrl}/changelog?startAt=0&maxResults=100`, { headers: authHeaders(), cache: "no-store" }),
    fetch(`${base}/rest/dev-status/1.0/issue/detail?issueId=${encodeURIComponent(issue.id)}&applicationType=${encodeURIComponent(applicationType)}&dataType=pullrequest`, {
      headers: authHeaders(),
      cache: "no-store"
    })
  ]);
  if (!detailResponse.ok || !firstChangelogResponse.ok) {
    throw new Error(`Não foi possível consultar o histórico de ${issue.key}.`);
  }
  const detail = await detailResponse.json();
  const firstChangelog = await firstChangelogResponse.json();
  let latestPullRequest: JiraTask["latestPullRequest"];
  if (devStatusResponse.ok) {
    const devStatus = await devStatusResponse.json();
    const pullRequests = (devStatus.detail ?? []).flatMap((item: any) => item.pullRequests ?? []);
    const latest = pullRequests
      .filter((pullRequest: any) => typeof pullRequest.url === "string")
      .sort((a: any, b: any) => new Date(b.lastUpdate ?? 0).getTime() - new Date(a.lastUpdate ?? 0).getTime())[0];
    if (latest) {
      latestPullRequest = {
        url: latest.url,
        title: latest.name ?? `PR #${latest.id}`,
        status: latest.status ?? "",
        updatedAt: latest.lastUpdate ?? ""
      };
    }
  }
  let histories = firstChangelog.values ?? [];
  const total = Number(firstChangelog.total ?? histories.length);
  if (total > histories.length) {
    const pageStarts: number[] = [];
    for (let startAt = 100; startAt < total; startAt += 100) pageStarts.push(startAt);
    const remainingPages = await Promise.all(pageStarts.map(async (startAt) => {
      const pageResponse = await fetch(
        `${issueUrl}/changelog?startAt=${startAt}&maxResults=100`,
        { headers: authHeaders(), cache: "no-store" }
      );
      if (!pageResponse.ok) throw new Error(`Não foi possível consultar todo o histórico de ${issue.key}.`);
      return pageResponse.json();
    }));
    const byId = new Map<string, any>();
    [firstChangelog, ...remainingPages]
      .flatMap((page) => page.values ?? [])
      .forEach((history) => byId.set(String(history.id), history));
    histories = [...byId.values()];
  }
  const targetNames = new Set([
    process.env.JIRA_IN_PROGRESS_STATUS || "Em andamento",
    process.env.JIRA_IN_PROGRESS_HISTORY_STATUS || "In Progress"
  ].map((name) => name.normalize("NFKC").trim().toLocaleLowerCase("pt-BR")));
  const matchesTarget = (id: unknown, name: unknown) =>
    (typeof id === "string" && inProgressStatusIds.has(id)) ||
    (typeof name === "string" && targetNames.has(name.normalize("NFKC").trim().toLocaleLowerCase("pt-BR")));
  const intervals: Array<{ start: number; end: number | null }> = [];
  let openStart: number | null = null;
  histories = [...histories].sort(
    (a: any, b: any) => new Date(a.created).getTime() - new Date(b.created).getTime()
  );
  const normalizeStatus = (value: unknown) =>
    typeof value === "string" ? value.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") : "";
  const reviewStatuses = new Set([
    process.env.JIRA_REVIEW_STATUS || "Em revisão",
    process.env.JIRA_REVIEW_HISTORY_STATUS || "In Review"
  ].map(normalizeStatus));
  const testStatuses = new Set([
    process.env.JIRA_TEST_STATUS || "Em teste",
    process.env.JIRA_TEST_HISTORY_STATUS || "In Testing"
  ].map(normalizeStatus));
  const todoStatuses = new Set([
    process.env.JIRA_TODO_STATUS || "TO DO",
    process.env.JIRA_TODO_HISTORY_STATUS || "To Do"
  ].map(normalizeStatus));
  let rejectedPullRequests = 0;
  let rejectedTests = 0;
  for (const history of histories) {
    for (const item of history.items ?? []) {
      if (item.field !== "status") continue;
      if (reviewStatuses.has(normalizeStatus(item.fromString)) && todoStatuses.has(normalizeStatus(item.toString))) {
        rejectedPullRequests += 1;
      }
      if (testStatuses.has(normalizeStatus(item.fromString)) && todoStatuses.has(normalizeStatus(item.toString))) {
        rejectedTests += 1;
      }
      const changedAt = new Date(history.created).getTime();
      if (matchesTarget(item.to, item.toString)) openStart = changedAt;
      if (matchesTarget(item.from, item.fromString) && openStart !== null) {
        intervals.push({ start: openStart, end: changedAt });
        openStart = null;
      }
    }
  }
  const isCurrentlyInProgress = matchesTarget(detail.fields?.status?.id, detail.fields?.status?.name);
  if (isCurrentlyInProgress) {
    const jiraFallback = new Date(detail.fields?.statuscategorychangedate || detail.fields?.created).getTime();
    intervals.push({ start: openStart ?? jiraFallback, end: null });
  }

  const assignmentChanges = histories
    .flatMap((history: any) => (history.items ?? [])
      .filter((item: any) => item.field === "assignee")
      .map((item: any) => ({ at: new Date(history.created).getTime(), from: String(item.from ?? ""), to: String(item.to ?? "") })))
    .sort((a: any, b: any) => a.at - b.at);
  const ownershipPeriods: Array<{ start: number; end: number | null }> = [];
  let ownedFrom: number | null = null;
  const issueCreatedAt = new Date(detail.fields?.created).getTime();
  const initiallyOwned = assignmentChanges.length
    ? assignmentChanges[0].from === currentUserId
    : String(detail.fields?.assignee?.accountId ?? "") === currentUserId;
  if (initiallyOwned) ownedFrom = issueCreatedAt;
  for (const change of assignmentChanges) {
    if (change.from === currentUserId && ownedFrom !== null) {
      ownershipPeriods.push({ start: ownedFrom, end: change.at });
      ownedFrom = null;
    }
    if (change.to === currentUserId && ownedFrom === null) ownedFrom = change.at;
  }
  if (ownedFrom !== null && String(detail.fields?.assignee?.accountId ?? "") === currentUserId) {
    ownershipPeriods.push({ start: ownedFrom, end: null });
  }

  const ownedIntervals = intervals.flatMap((interval) =>
    ownershipPeriods.flatMap((ownership) => {
      const start = Math.max(interval.start, ownership.start);
      const intervalEnd = interval.end ?? Number.POSITIVE_INFINITY;
      const ownershipEnd = ownership.end ?? Number.POSITIVE_INFINITY;
      const end = Math.min(intervalEnd, ownershipEnd);
      if (end <= start) return [];
      return [{ start, end: Number.isFinite(end) ? end : null }];
    })
  );
  return { task: { ...mapIssue(issue), rejectedPullRequests, rejectedTests, latestPullRequest }, intervals: ownedIntervals };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(items[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  );
  return results;
}

export async function getDashboardTasks(): Promise<{ tasks: JiraTask[]; inProgressTasks: InProgressTask[]; testingTasks: JiraTask[]; testingTotalCount: number; testingMyCount: number; statusOverview: TaskStatusOverview; workActivity: JiraWorkActivity[]; demo: boolean }> {
  if (!configured()) {
    return {
      tasks: mockTasks.map((task) => ({ ...task, canEditImplementation: true })),
      inProgressTasks: mockInProgressTasks.map((task) => ({ ...task, canEditImplementation: true })),
      testingTasks: [],
      testingTotalCount: 0,
      testingMyCount: 0,
      statusOverview: { blocked: [], review: [], testing: [], done: [] },
      workActivity: mockInProgressTasks.map((task) => ({ task, intervals: [{ start: task.startedAt, end: null }] })),
      demo: true
    };
  }
  const [todoIssues, progressIssues, recentIssues, testingResult, statusOverview] = await Promise.all([
    searchTasks(process.env.JIRA_TODO_STATUS || "TO DO"),
    searchTasks(process.env.JIRA_IN_PROGRESS_STATUS || "IN PROGRESS"),
    searchRecentTasks(),
    searchTestingTasks(),
    searchMyStatusOverview()
  ]);
  const uniqueIssues = new Map<string, any>();
  // Include the To Do cards as well: an issue can return to this status after
  // spending time in progress, and that elapsed time still needs to be shown.
  [...todoIssues, ...progressIssues, ...recentIssues, ...testingResult.issues].forEach((issue) => uniqueIssues.set(issue.id, issue));
  const inProgressStatusIds = new Set<string>(
    progressIssues.map((issue) => String(issue.fields?.status?.id)).filter(Boolean)
  );
  const rawWorkActivity = await mapWithConcurrency(
    [...uniqueIssues.values()],
    2,
    (issue) => getIssueActivity(issue, inProgressStatusIds, testingResult.currentUserId)
  );
  const testParentAssignees = await searchIssueAssignees(
    rawWorkActivity
      .filter(({ task }) => /ambiente de testes?/i.test(task.title))
      .map(({ task }) => task.parentTask?.key)
      .filter((key): key is string => Boolean(key))
  );
  const workActivity = rawWorkActivity.map((activity) => ({
    ...activity,
    task: {
      ...activity.task,
      parentTask: activity.task.parentTask ? {
        ...activity.task.parentTask,
        assignee: testParentAssignees.get(activity.task.parentTask.key)
      } : undefined,
      canEditImplementation: activity.task.assigneeAccountId === testingResult.currentUserId
    }
  }));
  const progressIds = new Set(progressIssues.map((issue) => issue.id));
  const inProgressTasks = workActivity
    .filter(({ task }) => progressIds.has(task.id))
    .map(({ task, intervals }) => ({
      ...task,
      startedAt: intervals.at(-1)!.start
    }));
  const activityTasks = new Map(workActivity.map(({ task }) => [task.id, task]));
  const myTestingIssues = testingResult.issues.filter(
    (issue) => String(issue.fields?.assignee?.accountId) === testingResult.currentUserId
  );
  const otherTestingIssues = testingResult.issues.filter(
    (issue) => String(issue.fields?.assignee?.accountId) !== testingResult.currentUserId
  );
  return {
    demo: false,
    tasks: todoIssues.map((issue) => activityTasks.get(issue.id) ?? mapIssue(issue)),
    inProgressTasks,
    testingTasks: otherTestingIssues.map((issue) => ({
      ...(activityTasks.get(issue.id) ?? mapIssue(issue)),
      testEnvironmentAssignee: testingResult.testEnvironmentAssignees.get(issue.key)
    })),
    testingTotalCount: testingResult.issues.length,
    testingMyCount: myTestingIssues.length,
    statusOverview,
    workActivity
  };
}

export async function moveToInProgress(issueKey: string) {
  if (!configured()) return { demo: true };
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const inProgressStatus = process.env.JIRA_IN_PROGRESS_STATUS || "IN PROGRESS";
  const escapedStatus = inProgressStatus.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const activeResponse = await fetch(`${base}/rest/api/3/search/jql`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      jql: `assignee = currentUser() AND status = "${escapedStatus}" AND key != "${issueKey.replace(/"/g, '\\"')}"`,
      fields: ["key"],
      maxResults: 1
    }),
    cache: "no-store"
  });
  if (!activeResponse.ok) throw await jiraError(activeResponse);
  const activeIssue = (await activeResponse.json()).issues?.[0];
  if (activeIssue) {
    throw new Error(`A task ${activeIssue.key} já está em andamento. Pare ou finalize essa task antes de iniciar outra.`);
  }
  const list = await fetch(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`, { headers: authHeaders(), cache: "no-store" });
  if (!list.ok) throw new Error(`Não foi possível consultar as transições (${list.status}).`);
  const data = await list.json();
  const transitionName = (process.env.JIRA_IN_PROGRESS_TRANSITION || "Em andamento").trim().toLowerCase();
  const targetStatus = (process.env.JIRA_IN_PROGRESS_STATUS || "IN PROGRESS").trim().toLowerCase();
  const transition = data.transitions?.find((item: any) =>
    item.name?.trim().toLowerCase() === transitionName ||
    item.to?.name?.trim().toLowerCase() === targetStatus
  );
  if (!transition) {
    throw new Error(
      `Nenhuma transição para o status exato "${process.env.JIRA_IN_PROGRESS_STATUS || "IN PROGRESS"}" foi encontrada no workflow.`
    );
  }
  const moved = await fetch(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`, {
    method: "POST", headers: authHeaders(), body: JSON.stringify({ transition: { id: transition.id } })
  });
  if (!moved.ok) throw new Error(`Não foi possível mover a tarefa (${moved.status}): ${await moved.text()}`);
  return { demo: false };
}

export async function moveToTodo(issueKey: string) {
  if (!configured()) return { demo: true };
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const issueUrl = `${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}`;
  const list = await fetch(`${issueUrl}/transitions`, { headers: authHeaders(), cache: "no-store" });
  if (!list.ok) throw new Error(`Não foi possível consultar as transições (${list.status}).`);
  const data = await list.json();
  const normalize = (value: unknown) =>
    typeof value === "string" ? value.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") : "";
  const targetNames = new Set([
    process.env.JIRA_TODO_STATUS,
    process.env.JIRA_TODO_TRANSITION,
    process.env.JIRA_TODO_HISTORY_STATUS,
    "TO DO",
    "To Do",
    "Tarefas pendentes"
  ].filter(Boolean).map(normalize));
  const transitions = Array.isArray(data.transitions) ? data.transitions : [];
  const transition = transitions.find((item: any) => targetNames.has(normalize(item.to?.name)))
    ?? transitions.find((item: any) => targetNames.has(normalize(item.name)))
    ?? transitions.find((item: any) => normalize(item.to?.statusCategory?.key) === "new");
  if (!transition) {
    const available = transitions.map((item: any) => item.to?.name || item.name).filter(Boolean).join(", ");
    throw new Error(`Nenhuma transição para TO DO foi encontrada no workflow.${available ? ` Destinos disponíveis: ${available}.` : ""}`);
  }
  const moved = await fetch(`${issueUrl}/transitions`, {
    method: "POST", headers: authHeaders(), body: JSON.stringify({ transition: { id: transition.id } })
  });
  if (!moved.ok) throw new Error(`Não foi possível retornar a tarefa para TODO (${moved.status}): ${await moved.text()}`);
  const confirmation = await fetch(`${issueUrl}?fields=status`, { headers: authHeaders(), cache: "no-store" });
  if (!confirmation.ok) throw new Error("A transição foi enviada, mas não foi possível confirmar o novo status no Jira.");
  const status = (await confirmation.json()).fields?.status;
  if (normalize(status?.statusCategory?.key) !== "new" && !targetNames.has(normalize(status?.name))) {
    throw new Error(`O Jira não retornou a tarefa para TO DO. Status atual: ${status?.name || "desconhecido"}.`);
  }
  return { demo: false, status: status?.name || "TO DO" };
}

export async function moveToReview(issueKey: string) {
  if (!configured()) return { demo: true };
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const list = await fetchJiraForFinish(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`, { headers: authHeaders(), cache: "no-store" });
  if (!list.ok) throw new Error(`Não foi possível consultar as transições (${list.status}).`);
  const data = await list.json();
  const normalizeName = (value: unknown) =>
    typeof value === "string" ? value.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") : "";
  const transitionName = normalizeName(process.env.JIRA_FINISH_TRANSITION || "Desenvolvimento finalizado");
  const targetStatus = normalizeName(process.env.JIRA_REVIEW_PR_STATUS || "Revisão PR");
  const transition = data.transitions?.find((item: any) =>
    normalizeName(item.name) === transitionName || normalizeName(item.to?.name) === targetStatus
  );
  if (!transition) {
    throw new Error(`Nenhuma transição para o status "${process.env.JIRA_REVIEW_PR_STATUS || "Revisão PR"}" foi encontrada no workflow.`);
  }
  const moved = await fetchJiraForFinish(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`, {
    method: "POST", headers: authHeaders(), body: JSON.stringify({ transition: { id: transition.id } })
  });
  if (!moved.ok) throw new Error(`Não foi possível finalizar a tarefa (${moved.status}): ${await moved.text()}`);
  return { demo: false };
}

function parseJiraDuration(value: string) {
  const clean = value.trim().toLowerCase();
  if (!clean) return 0;
  let seconds = 0;
  let matched = "";
  const units: Record<string, number> = { w: 5 * 8 * 3600, d: 8 * 3600, h: 3600, m: 60 };
  for (const match of clean.matchAll(/(\d+(?:[.,]\d+)?)\s*([wdhm])/g)) {
    seconds += Number(match[1].replace(",", ".")) * units[match[2]];
    matched += match[0];
  }
  if (!matched || clean.replace(/(\d+(?:[.,]\d+)?)\s*([wdhm])/g, "").trim()) {
    throw new Error('Use o formato do Jira, por exemplo: "2h", "1h 30m" ou "1d".');
  }
  return Math.round(seconds);
}

async function fetchJiraForFinish(url: string, init?: RequestInit) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (error) {
      lastError = error;
    }
  }
  const cause = lastError instanceof Error && "cause" in lastError
    ? (lastError as Error & { cause?: { code?: string } }).cause?.code
    : undefined;
  throw new Error(`Não foi possível conectar ao Jira${cause ? ` (${cause})` : ""}. Tente confirmar novamente em alguns instantes.`);
}

export async function saveOriginalEstimate(issueKey: string, originalEstimate: string) {
  const cleanEstimate = originalEstimate.trim();
  if (!cleanEstimate) throw new Error("Informe o tempo estimado.");
  const originalEstimateSeconds = parseJiraDuration(cleanEstimate);
  if (!configured()) return { demo: true, originalEstimate: cleanEstimate, originalEstimateSeconds };

  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const response = await fetchJiraForFinish(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ fields: { timetracking: { originalEstimate: cleanEstimate } } })
  });
  if (!response.ok) {
    throw new Error(`Não foi possível salvar o tempo estimado (${response.status}): ${await response.text()}`);
  }
  return { demo: false, originalEstimate: cleanEstimate, originalEstimateSeconds };
}

export async function finishWithTimeTracking(issueKey: string, originalEstimate: string, desiredTimeSpent: string, bugClassificationId: string | null) {
  if (!configured()) return { demo: true };
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const classificationFieldId = process.env.JIRA_BUG_CLASSIFICATION_FIELD_ID || "customfield_10419";
  const issueResponse = await fetchJiraForFinish(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=timetracking,${classificationFieldId}`, { headers: authHeaders(), cache: "no-store" });
  if (!issueResponse.ok) throw new Error("Não foi possível consultar o controle de tempo da task.");
  const issue = await issueResponse.json();
  const currentSpentSeconds = Number(issue.fields?.timetracking?.timeSpentSeconds ?? 0);
  const desiredSpentSeconds = parseJiraDuration(desiredTimeSpent);
  if (desiredSpentSeconds < currentSpentSeconds) {
    throw new Error(`O tempo usado não pode ser menor que o já registrado (${issue.fields?.timetracking?.timeSpent || "0m"}).`);
  }
  const cleanEstimate = originalEstimate.trim();
  if (cleanEstimate) parseJiraDuration(cleanEstimate);
  const timeToAdd = desiredSpentSeconds - currentSpentSeconds;
  const existingClassification = issue.fields?.[classificationFieldId];
  let selectedClassification: { id: string; value: string } | undefined;
  if (!existingClassification && bugClassificationId) {
    const metadata = await getImplementationMetadata(issueKey);
    selectedClassification = metadata.options.find((option: { id: string; value: string }) => option.id === bugClassificationId);
    if (!selectedClassification) throw new Error("A classificação de bug selecionada não é válida para esta task.");
  }

  if ((cleanEstimate && cleanEstimate !== issue.fields?.timetracking?.originalEstimate) || selectedClassification) {
    const fields: Record<string, unknown> = {};
    if (cleanEstimate && cleanEstimate !== issue.fields?.timetracking?.originalEstimate) {
      fields.timetracking = { originalEstimate: cleanEstimate };
    }
    if (selectedClassification) fields[classificationFieldId] = { id: selectedClassification.id };
    const estimateResponse = await fetchJiraForFinish(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}`, {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({ fields })
    });
    if (!estimateResponse.ok) throw new Error(`Não foi possível salvar os dados da finalização (${estimateResponse.status}): ${await estimateResponse.text()}`);
  }
  if (timeToAdd > 0) {
    const worklogResponse = await fetchJiraForFinish(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog?adjustEstimate=auto`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        timeSpentSeconds: timeToAdd,
        started: new Date().toISOString().replace("Z", "+0000"),
        comment: {
          type: "doc",
          version: 1,
          content: [{ type: "paragraph", content: [{ type: "text", text: "Tempo registrado ao finalizar o desenvolvimento no Jira Focus." }] }]
        }
      })
    });
    if (!worklogResponse.ok) throw new Error(`Não foi possível registrar o tempo usado (${worklogResponse.status}): ${await worklogResponse.text()}`);
  }
  return moveToReview(issueKey);
}

export async function replyToComment(issueKey: string, text: string, replyTo: { id: string; author: string }) {
  if (!configured()) {
    return {
      id: replyTo.id,
      author: replyTo.author,
      body: `Resposta de Você:\n${text}`,
      created: new Date().toISOString()
    };
  }
  const cleanText = text.trim();
  if (!cleanText) throw new Error("Digite uma resposta antes de enviar.");
  if (cleanText.length > 10000) throw new Error("A resposta deve ter no máximo 10.000 caracteres.");
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const commentUrl = `${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment/${encodeURIComponent(replyTo.id)}`;
  const [originalResponse, myselfResponse] = await Promise.all([
    fetch(commentUrl, { headers: authHeaders(), cache: "no-store" }),
    fetch(`${base}/rest/api/3/myself`, { headers: authHeaders(), cache: "no-store" })
  ]);
  if (!originalResponse.ok) throw new Error(`Não foi possível consultar o comentário original (${originalResponse.status}).`);
  if (!myselfResponse.ok) throw new Error("Não foi possível identificar o usuário que está respondendo.");
  const originalComment = await originalResponse.json();
  const currentUser = await myselfResponse.json();
  const textNodes = cleanText.split("\n").flatMap((line, index) => [
    ...(index ? [{ type: "hardBreak" }] : []),
    { type: "text", text: line || " " }
  ]);
  const originalBody = originalComment.body?.type === "doc"
    ? originalComment.body
    : { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: String(originalComment.body ?? "") }] }] };
  const response = await fetch(commentUrl, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({
      body: {
        type: "doc",
        version: 1,
        content: [
          ...(originalBody.content ?? []),
          { type: "rule" },
          { type: "paragraph", content: [{ type: "text", text: `Resposta de ${currentUser.displayName ?? "usuário"}:`, marks: [{ type: "strong" }] }] },
          { type: "paragraph", content: textNodes }
        ]
      }
    })
  });
  if (!response.ok) throw new Error(`Não foi possível anexar a resposta ao comentário original (${response.status}): ${await response.text()}`);
  const comment = await response.json();
  return {
    id: String(comment.id),
    author: comment.author?.displayName ?? "Você",
    authorAccountId: comment.author?.accountId,
    body: textFromAdf(comment.body),
    created: comment.created
  };
}

export async function likeComment(issueKey: string, commentId: string) {
  if (!configured()) {
    return { liked: true };
  }
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const commentUrl = `${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment/${encodeURIComponent(commentId)}`;
  const [commentResponse, myselfResponse] = await Promise.all([
    fetch(commentUrl, { headers: authHeaders(), cache: "no-store" }),
    fetch(`${base}/rest/api/3/myself`, { headers: authHeaders(), cache: "no-store" })
  ]);
  if (!commentResponse.ok) throw new Error(`Não foi possível consultar o comentário (${commentResponse.status}).`);
  if (!myselfResponse.ok) throw new Error("Não foi possível identificar o usuário que está curtindo.");

  const comment = await commentResponse.json();
  const currentUser = await myselfResponse.json();
  const likeText = `👍 Curtido por ${currentUser.displayName ?? "usuário"} via Jira Focus.`;
  if (textFromAdf(comment.body).includes(likeText)) return { liked: true };

  const originalBody = comment.body?.type === "doc"
    ? comment.body
    : { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: String(comment.body ?? "") }] }] };
  const response = await fetch(commentUrl, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({
      body: {
        ...originalBody,
        content: [
          ...(originalBody.content ?? []),
          { type: "paragraph", content: [{ type: "text", text: likeText, marks: [{ type: "em" }] }] }
        ]
      }
    })
  });
  if (!response.ok) throw new Error(`Não foi possível curtir o comentário no Jira (${response.status}): ${await response.text()}`);
  return { liked: true };
}

export async function getImplementationMetadata(issueKey: string) {
  if (!configured()) return { options: [], classificationEditable: false };
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const fieldId = process.env.JIRA_BUG_CLASSIFICATION_FIELD_ID || "customfield_10419";
  const response = await fetch(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/editmeta`, { headers: authHeaders(), cache: "no-store" });
  if (!response.ok) throw new Error("Não foi possível carregar as opções de classificação do bug.");
  const data = await response.json();
  const classificationField = data.fields?.[fieldId];
  return {
    classificationEditable: Boolean(classificationField),
    options: (classificationField?.allowedValues ?? []).map((option: any) => ({
      id: String(option.id),
      value: option.value
    }))
  };
}

export async function searchLinkableIssues(query: string, currentIssueKey?: string) {
  if (!configured() || query.trim().length < 2) return { issues: [] };
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const source = process.env.JIRA_HISTORY_JQL || process.env.JIRA_JQL || "project = FCOMEX";
  const project = source.match(/\bproject\s*=\s*"?([A-Z][A-Z0-9_-]+)"?/i)?.[1] || "FCOMEX";
  const clean = query.trim();
  const escaped = clean.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const lookup = /^[A-Z][A-Z0-9_-]+-\d+$/i.test(clean)
    ? `key = "${escaped.toUpperCase()}"`
    : `summary ~ "${escaped}*"`;
  const response = await fetch(`${base}/rest/api/3/search/jql`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      jql: `project = ${project} AND (${lookup})${currentIssueKey ? ` AND key != "${currentIssueKey}"` : ""} ORDER BY updated DESC`,
      fields: ["summary", "status", "issuetype"],
      maxResults: 8
    }),
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Não foi possível buscar as tasks.");
  const data = await response.json();
  return {
    issues: (data.issues ?? []).map((issue: any) => ({
      key: issue.key,
      title: issue.fields?.summary ?? issue.key,
      status: issue.fields?.status?.name,
      type: issue.fields?.issuetype?.name
    }))
  };
}

export async function getTaskByKey(issueKey: string): Promise<JiraTask> {
  const input = issueKey.trim().toUpperCase();
  const source = process.env.JIRA_HISTORY_JQL || process.env.JIRA_JQL || "";
  const projectKey = process.env.JIRA_PROJECT_KEY
    || source.match(/\bproject\s*=\s*"?([A-Z][A-Z0-9_-]+)"?/i)?.[1]
    || "FCOMEX";
  const key = /^\d+$/.test(input) ? `${projectKey.toUpperCase()}-${input}` : input;
  if (!/^[A-Z][A-Z0-9_-]+-\d+$/.test(key)) throw new Error("Informe o número da task ou uma chave válida, como 21582 ou FCOMEX-21582.");
  if (!configured()) {
    const task = [...mockTasks, ...mockInProgressTasks].find((item) => item.key === key);
    if (!task) throw new Error("Task não encontrada.");
    return { ...task, canEditImplementation: true };
  }
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const fields = ["summary", "description", "priority", "issuetype", "assignee", "status", "comment", "attachment", "customfield_10056", "customfield_10419", "timetracking", "issuelinks", "parent"];
  const [issueResponse, myselfResponse] = await Promise.all([
    fetch(`${base}/rest/api/3/issue/${encodeURIComponent(key)}?fields=${fields.join(",")}`, { headers: authHeaders(), cache: "no-store" }),
    fetch(`${base}/rest/api/3/myself`, { headers: authHeaders(), cache: "no-store" })
  ]);
  if (issueResponse.status === 404) throw new Error(`A task ${key} não foi encontrada ou você não possui acesso.`);
  if (!issueResponse.ok) throw await jiraError(issueResponse);
  if (!myselfResponse.ok) throw new Error("Não foi possível identificar o usuário atual do Jira.");
  const issue = await issueResponse.json();
  const currentUserId = String((await myselfResponse.json()).accountId);
  const currentStatusId = String(issue.fields?.status?.id ?? "");
  const inProgressNames = new Set([
    process.env.JIRA_IN_PROGRESS_STATUS || "Em andamento",
    process.env.JIRA_IN_PROGRESS_HISTORY_STATUS || "In Progress"
  ].map(normalizeStatusName));
  const inProgressIds = inProgressNames.has(normalizeStatusName(issue.fields?.status?.name)) && currentStatusId
    ? new Set([currentStatusId])
    : new Set<string>();
  const activity = await getIssueActivity(issue, inProgressIds, currentUserId);
  return {
    ...activity.task,
    canEditImplementation: activity.task.assigneeAccountId === currentUserId
  };
}

export async function getTaskBranches(issueKey: string): Promise<Array<{ name: string; url?: string; updatedAt?: string }>> {
  const key = issueKey.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_-]+-\d+$/.test(key)) throw new Error("Chave da task inválida.");
  if (!configured()) return [];

  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const issueResponse = await fetch(
    `${base}/rest/api/3/issue/${encodeURIComponent(key)}?fields=summary`,
    { headers: authHeaders(), cache: "no-store" }
  );
  if (!issueResponse.ok) throw await jiraError(issueResponse);
  const issue = await issueResponse.json();
  const applicationType = process.env.JIRA_DEV_APPLICATION_TYPE || "bitbucket";
  const branchResponse = await fetch(
    `${base}/rest/dev-status/1.0/issue/detail?issueId=${encodeURIComponent(issue.id)}&applicationType=${encodeURIComponent(applicationType)}&dataType=branch`,
    { headers: authHeaders(), cache: "no-store" }
  );
  if (!branchResponse.ok) throw new Error(`Não foi possível consultar as branches vinculadas a ${key}.`);

  const data = await branchResponse.json();
  const branches = (data.detail ?? [])
    .flatMap((item: any) => item.branches ?? [])
    .filter((branch: any) => typeof branch.name === "string" && branch.name.trim())
    .map((branch: any) => ({
      name: branch.name.trim(),
      url: typeof branch.url === "string" ? branch.url : undefined,
      updatedAt: typeof branch.lastUpdate === "string" ? branch.lastUpdate : undefined
    }))
    .sort((a: any, b: any) => new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime());
  return [...new Map<string, { name: string; url?: string; updatedAt?: string }>(
    branches.map((branch: { name: string; url?: string; updatedAt?: string }) => [branch.name, branch] as const)
  ).values()];
}

export async function updateImplementation(issueKey: string, text: string, implementationAdf: unknown, bugClassificationId: string | null, causedByTaskKey: string | null) {
  const validAdf = implementationAdf && typeof implementationAdf === "object"
    && (implementationAdf as any).type === "doc"
    && (implementationAdf as any).version === 1
    && Array.isArray((implementationAdf as any).content);
  if (!configured()) return { implementation: text, implementationAdf: validAdf ? implementationAdf : undefined, bugClassification: undefined };
  if (text.length > 30000) throw new Error("O texto de implementação deve ter no máximo 30.000 caracteres.");
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const classificationFieldId = process.env.JIRA_BUG_CLASSIFICATION_FIELD_ID || "customfield_10419";
  const [issueResponse, myselfResponse, metadata] = await Promise.all([
    fetch(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=assignee,issuelinks,${classificationFieldId}`, { headers: authHeaders(), cache: "no-store" }),
    fetch(`${base}/rest/api/3/myself`, { headers: authHeaders(), cache: "no-store" }),
    getImplementationMetadata(issueKey)
  ]);
  if (!issueResponse.ok || !myselfResponse.ok) throw new Error("Não foi possível validar o responsável pela task.");
  const issue = await issueResponse.json();
  const myself = await myselfResponse.json();
  if (!issue.fields?.assignee?.accountId || issue.fields.assignee.accountId !== myself.accountId) {
    throw new Error("Somente o responsável pela task pode editar a implementação.");
  }
  const selectedClassification = metadata.options.find((option: { id: string; value: string }) => option.id === bugClassificationId);
  if (metadata.classificationEditable && bugClassificationId && !selectedClassification) {
    throw new Error("A classificação de bug selecionada não é válida para esta task.");
  }
  const currentClassification = issue.fields?.[classificationFieldId]
    ? {
        id: String(issue.fields[classificationFieldId].id),
        value: issue.fields[classificationFieldId].value
      }
    : undefined;
  const cleanCausedByKey = causedByTaskKey?.trim().toUpperCase() || null;
  if (cleanCausedByKey === issueKey.toUpperCase()) throw new Error("Uma task não pode ser causa dela mesma.");
  const existingCausedByTasks = (issue.fields?.issuelinks ?? [])
    .filter((link: any) => normalizeStatusName(link.type?.inward) === "is caused by" && link.inwardIssue)
    .map((link: any) => ({
      key: link.inwardIssue.key,
      title: link.inwardIssue.fields?.summary ?? link.inwardIssue.key,
      status: link.inwardIssue.fields?.status?.name
    }));
  const paragraphs = text.split(/\n{2,}/).filter((block) => block.trim()).map((block) => {
    const lines = block.split("\n");
    const content = lines.flatMap((line, index) => [
      ...(index ? [{ type: "hardBreak" }] : []),
      {
        type: "text",
        text: line || " ",
        ...(/^\s*\d+\s*-\s*|:\s*$/.test(line) ? { marks: [{ type: "strong" }] } : {})
      }
    ]);
    return { type: "paragraph", content };
  });
  const fieldId = process.env.JIRA_IMPLEMENTATION_FIELD_ID || "customfield_10056";
  const adf = validAdf
    ? implementationAdf
    : { type: "doc", version: 1, content: paragraphs.length ? paragraphs : [{ type: "paragraph", content: [] }] };
  const fields: Record<string, unknown> = {
    [fieldId]: adf
  };
  if (metadata.classificationEditable) {
    fields[classificationFieldId] = selectedClassification ? { id: selectedClassification.id } : null;
  }
  const response = await fetch(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ fields })
  });
  if (!response.ok) throw new Error(`Não foi possível salvar a implementação (${response.status}): ${await response.text()}`);
  if (cleanCausedByKey && !existingCausedByTasks.some((linked: { key: string }) => linked.key === cleanCausedByKey)) {
    const linkResponse = await fetch(`${base}/rest/api/3/issueLink`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        type: { id: process.env.JIRA_CAUSED_BY_LINK_TYPE_ID || "10006" },
        inwardIssue: { key: cleanCausedByKey },
        outwardIssue: { key: issueKey }
      })
    });
    if (!linkResponse.ok) throw new Error(`A implementação foi salva, mas não foi possível vincular a task causadora (${linkResponse.status}): ${await linkResponse.text()}`);
    const linkedIssueResponse = await fetch(`${base}/rest/api/3/issue/${encodeURIComponent(cleanCausedByKey)}?fields=summary,status`, { headers: authHeaders(), cache: "no-store" });
    if (linkedIssueResponse.ok) {
      const linkedIssue = await linkedIssueResponse.json();
      existingCausedByTasks.push({
        key: linkedIssue.key,
        title: linkedIssue.fields?.summary ?? linkedIssue.key,
        status: linkedIssue.fields?.status?.name
      });
    }
  }
  return {
    implementation: text,
    implementationAdf: adf,
    bugClassification: metadata.classificationEditable ? selectedClassification : currentClassification,
    causedByTasks: existingCausedByTasks
  };
}
