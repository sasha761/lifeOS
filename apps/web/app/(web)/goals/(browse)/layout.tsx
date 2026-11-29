import { Suspense } from "react";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { LIFE_DOMAINS } from "@lifeos/domain";
import { GoalsBrowser } from "@/components/goals/goals-browser";
import { GOALS_VIEW_COOKIE, parseGoalsView } from "@/lib/goals-view";
import { getPageSession } from "@/server/auth";
import { getUserPreferencesService } from "@/server/core";

// Keeping both views in the layout preserves their state while the selected goal changes.
export default async function GoalsBrowseLayout({ children }: { children: ReactNode }) {
  const session = await getPageSession();
  if (!session) return children;
  const [preferences, cookieStore] = await Promise.all([getUserPreferencesService().get(session.actor), cookies()]);
  const savedView = parseGoalsView(cookieStore.get(GOALS_VIEW_COOKIE)?.value) ?? "board";
  return <Suspense>
    <GoalsBrowser preferences={preferences} savedView={savedView} domains={LIFE_DOMAINS.map((value) => ({ key: value.key, label: value.name.ru }))}>{children}</GoalsBrowser>
  </Suspense>;
}
