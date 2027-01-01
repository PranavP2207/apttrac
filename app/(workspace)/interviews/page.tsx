import { formatInTimeZone } from "date-fns-tz";
import { getInterviewsWorkspaceData } from "@/features/interviews/queries";
import { InterviewsWorkspace } from "@/features/interviews/components/interviews-workspace";

export default async function InterviewsPage() {
  const data = await getInterviewsWorkspaceData();
  const now = new Date();
  const initialToday = formatInTimeZone(now, data.timezone, "yyyy-MM-dd");
  const initialMonth = initialToday.slice(0, 7);

  return (
    <InterviewsWorkspace
      data={data}
      initialMonth={initialMonth}
      initialToday={initialToday}
    />
  );
}
