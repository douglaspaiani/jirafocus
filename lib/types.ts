export type JiraTask = {
  id: string;
  key: string;
  title: string;
  description: string;
  priority: string;
  type: string;
  assignee?: string;
  assigneeAccountId?: string;
  testEnvironmentAssignee?: string;
  status?: string;
  implementation?: string;
  implementationAdf?: JiraAdfDocument;
  canEditImplementation?: boolean;
  originalEstimate?: string;
  originalEstimateSeconds?: number;
  timeSpent?: string;
  timeSpentSeconds?: number;
  bugClassification?: {
    id: string;
    value: string;
  };
  causedByTasks?: Array<{
    key: string;
    title: string;
    status?: string;
  }>;
  parentTask?: {
    key: string;
    title: string;
    status?: string;
    assignee?: string;
  };
  rejectedPullRequests?: number;
  rejectedTests?: number;
  latestPullRequest?: {
    url: string;
    title: string;
    status: string;
    updatedAt: string;
  };
  comments?: JiraComment[];
  attachments?: JiraAttachment[];
};

export type JiraAdfDocument = {
  type: "doc";
  version: 1;
  content: Array<Record<string, unknown>>;
};

export type JiraComment = {
  id: string;
  author: string;
  authorAccountId?: string;
  body: string;
  created: string;
  likedByCurrentUser?: boolean;
};

export type JiraAttachment = {
  id: string;
  filename: string;
  size: number;
  mimeType: string;
  contentUrl: string;
  author: string;
  created: string;
};

export type InProgressTask = JiraTask & {
  startedAt: number;
};

export type JiraWorkActivity = {
  task: JiraTask;
  intervals: Array<{ start: number; end: number | null }>;
};

export type TimeEntry = {
  taskId: string;
  key: string;
  title: string;
  date: string;
  seconds: number;
};

export type ActiveTimer = {
  task: JiraTask;
  startedAt: number;
  accumulatedSeconds: number;
};

export type TaskStatusOverview = {
  blocked: JiraTask[];
  review: JiraTask[];
  testing: JiraTask[];
  done: JiraTask[];
};
