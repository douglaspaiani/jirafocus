import { formatWorkSchedule, parseWorkSchedule } from "@/lib/workTime";

export async function GET() {
  try {
    const workSchedule = parseWorkSchedule(process.env.WORK_SCHEDULE);
    return Response.json({
      workSchedule,
      workScheduleLabel: formatWorkSchedule(workSchedule),
      jiraTodoStatus: process.env.JIRA_TODO_STATUS || "TO DO",
      jiraInProgressStatus: process.env.JIRA_IN_PROGRESS_STATUS || "IN PROGRESS",
      jiraBaseUrl: process.env.JIRA_BASE_URL?.replace(/\/$/, "") || ""
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Configuração de horário inválida." },
      { status: 500 }
    );
  }
}
