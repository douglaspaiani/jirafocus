export type SprintOption = {
  id: number;
  name: string;
  state: string;
  startDate?: string;
  endDate?: string;
};

export type MetricPerson = {
  name: string;
  delivered: number;
  rejectedPullRequests: number;
  rejectedTests: number;
};

export type DailyMetric = {
  date: string;
  delivered: number;
  rejectedPullRequests: number;
  rejectedTests: number;
};

export type MetricsResult = {
  month: string;
  scope: "individual" | "team";
  selectedSprintId: string;
  currentSprint?: SprintOption;
  sprints: SprintOption[];
  totals: {
    delivered: number;
    rejectedPullRequests: number;
    rejectedTests: number;
    contributors: number;
    qualityRate: number;
  };
  daily: DailyMetric[];
  people: MetricPerson[];
};

function configured() {
  return Boolean(process.env.JIRA_BASE_URL && process.env.JIRA_EMAIL && process.env.JIRA_API_TOKEN);
}

function authHeaders() {
  const token = Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
  return { Authorization: `Basic ${token}`, Accept: "application/json", "Content-Type": "application/json" };
}

function normalize(value: unknown) {
  return typeof value === "string" ? value.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") : "";
}

function projectKey() {
  if (process.env.JIRA_PROJECT_KEY) return process.env.JIRA_PROJECT_KEY;
  const source = process.env.JIRA_METRICS_JQL || process.env.JIRA_HISTORY_JQL || process.env.JIRA_JQL || "";
  return source.match(/\bproject\s*=\s*"?([A-Z][A-Z0-9_-]+)"?/i)?.[1] || "FCOMEX";
}

async function jiraJson(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, headers: authHeaders(), cache: "no-store" });
  if (!response.ok) throw new Error(`Jira respondeu ${response.status}: ${await response.text()}`);
  return response.json();
}

async function getBoardId(base: string) {
  if (process.env.JIRA_BOARD_ID) return Number(process.env.JIRA_BOARD_ID);
  const data = await jiraJson(`${base}/rest/agile/1.0/board?projectKeyOrId=${encodeURIComponent(projectKey())}&maxResults=50`);
  const board = data.values?.[0];
  if (!board) throw new Error(`Nenhum board foi encontrado para o projeto ${projectKey()}.`);
  return Number(board.id);
}

async function getSprints(base: string) {
  const boardId = await getBoardId(base);
  const all: SprintOption[] = [];
  let startAt = 0;
  while (true) {
    const data = await jiraJson(`${base}/rest/agile/1.0/board/${boardId}/sprint?state=active,closed,future&startAt=${startAt}&maxResults=50`);
    all.push(...(data.values ?? []).map((sprint: any) => ({
      id: Number(sprint.id),
      name: sprint.name,
      state: sprint.state,
      startDate: sprint.startDate,
      endDate: sprint.endDate
    })));
    if (data.isLast || startAt + Number(data.maxResults ?? 50) >= Number(data.total ?? 0)) break;
    startAt += Number(data.maxResults ?? 50);
  }
  return all.sort((a, b) =>
    new Date(b.startDate ?? b.endDate ?? 0).getTime() - new Date(a.startDate ?? a.endDate ?? 0).getTime()
  );
}

function metricsScopeJql() {
  if (process.env.JIRA_METRICS_JQL) return process.env.JIRA_METRICS_JQL.replace(/\s+ORDER BY[\s\S]*$/i, "").trim();
  return `project = ${projectKey()}`;
}

async function searchMetricIssues(base: string, jql: string) {
  const issues: any[] = [];
  let nextPageToken: string | undefined;
  do {
    const data = await jiraJson(`${base}/rest/api/3/search/jql`, {
      method: "POST",
      body: JSON.stringify({
        jql,
        fields: ["summary", "assignee", "status"],
        maxResults: 100,
        ...(nextPageToken ? { nextPageToken } : {})
      })
    });
    issues.push(...(data.issues ?? []));
    nextPageToken = data.isLast === false ? data.nextPageToken : undefined;
  } while (nextPageToken);
  return issues;
}

async function getChangelog(base: string, issueKey: string) {
  const histories: any[] = [];
  let startAt = 0;
  while (true) {
    const data = await jiraJson(`${base}/rest/api/3/issue/${encodeURIComponent(issueKey)}/changelog?startAt=${startAt}&maxResults=100`);
    histories.push(...(data.values ?? []));
    startAt += Number(data.maxResults ?? 100);
    if (startAt >= Number(data.total ?? histories.length)) break;
  }
  return histories;
}

function monthRange(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Mês inválido.");
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 1));
  return {
    start,
    end,
    startKey: start.toISOString().slice(0, 10),
    endKey: end.toISOString().slice(0, 10)
  };
}

export async function getMonthlyMetrics(month: string, scope: "individual" | "team", requestedSprint?: string): Promise<MetricsResult> {
  if (!configured()) {
    return {
      month, scope, selectedSprintId: "all", sprints: [],
      totals: { delivered: 0, rejectedPullRequests: 0, rejectedTests: 0, contributors: 0, qualityRate: 100 },
      daily: [], people: []
    };
  }
  const base = process.env.JIRA_BASE_URL!.replace(/\/$/, "");
  const sprints = await getSprints(base);
  const currentSprint = sprints.find((sprint) => sprint.state === "active");
  const selectedSprintId = requestedSprint || (currentSprint ? String(currentSprint.id) : "all");
  const range = monthRange(month);
  const jql = [
    `(${metricsScopeJql()})`,
    `updated >= "${range.startKey}"`,
    `updated < "${range.endKey}"`,
    scope === "individual" ? "assignee = currentUser()" : "",
    selectedSprintId !== "all" ? `sprint = ${Number(selectedSprintId)}` : ""
  ].filter(Boolean).join(" AND ") + " ORDER BY updated DESC";
  const issues = await searchMetricIssues(base, jql);

  const reviewStatuses = new Set([
    process.env.JIRA_REVIEW_STATUS || "Em revisão",
    process.env.JIRA_REVIEW_HISTORY_STATUS || "In Review"
  ].map(normalize));
  const testStatuses = new Set([
    process.env.JIRA_TEST_STATUS || "Em teste",
    process.env.JIRA_TEST_HISTORY_STATUS || "In Testing"
  ].map(normalize));
  const todoStatuses = new Set([
    process.env.JIRA_TODO_STATUS || "TO DO",
    process.env.JIRA_TODO_HISTORY_STATUS || "To Do"
  ].map(normalize));
  const doneStatuses = new Set([
    process.env.JIRA_DONE_STATUS || "Done",
    process.env.JIRA_DONE_HISTORY_STATUS || "Concluído",
    "Concluída"
  ].map(normalize));

  const daily = new Map<string, DailyMetric>();
  const people = new Map<string, MetricPerson & { deliveredIds: Set<string> }>();
  const deliveredIds = new Set<string>();
  let rejectedPullRequests = 0;
  let rejectedTests = 0;
  const dayMetric = (date: string) => {
    if (!daily.has(date)) daily.set(date, { date, delivered: 0, rejectedPullRequests: 0, rejectedTests: 0 });
    return daily.get(date)!;
  };

  for (let index = 0; index < issues.length; index += 10) {
    const batch = issues.slice(index, index + 10);
    const histories = await Promise.all(batch.map((issue) => getChangelog(base, issue.key)));
    batch.forEach((issue, batchIndex) => {
      const personName = issue.fields?.assignee?.displayName ?? "Sem responsável";
      if (!people.has(personName)) people.set(personName, { name: personName, delivered: 0, rejectedPullRequests: 0, rejectedTests: 0, deliveredIds: new Set() });
      const person = people.get(personName)!;
      for (const history of histories[batchIndex]) {
        const changedAt = new Date(history.created);
        if (changedAt < range.start || changedAt >= range.end) continue;
        const date = history.created.slice(0, 10);
        for (const item of history.items ?? []) {
          if (item.field !== "status") continue;
          const from = normalize(item.fromString);
          const to = normalize(item.toString);
          if (reviewStatuses.has(from) && todoStatuses.has(to)) {
            rejectedPullRequests += 1;
            person.rejectedPullRequests += 1;
            dayMetric(date).rejectedPullRequests += 1;
          }
          if (testStatuses.has(from) && todoStatuses.has(to)) {
            rejectedTests += 1;
            person.rejectedTests += 1;
            dayMetric(date).rejectedTests += 1;
          }
          if (doneStatuses.has(to) && !deliveredIds.has(issue.id)) {
            deliveredIds.add(issue.id);
            person.deliveredIds.add(issue.id);
            person.delivered += 1;
            dayMetric(date).delivered += 1;
          }
        }
      }
    });
  }

  const delivered = deliveredIds.size;
  const totalOutcomes = delivered + rejectedPullRequests + rejectedTests;
  return {
    month,
    scope,
    selectedSprintId,
    currentSprint,
    sprints: sprints.slice(0, 60),
    totals: {
      delivered,
      rejectedPullRequests,
      rejectedTests,
      contributors: [...people.values()].filter((person) => person.delivered + person.rejectedPullRequests + person.rejectedTests > 0).length,
      qualityRate: totalOutcomes ? Math.round((delivered / totalOutcomes) * 100) : 100
    },
    daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    people: [...people.values()]
      .map(({ deliveredIds: _deliveredIds, ...person }) => person)
      .filter((person) => person.delivered + person.rejectedPullRequests + person.rejectedTests > 0)
      .sort((a, b) => b.delivered - a.delivered)
  };
}
