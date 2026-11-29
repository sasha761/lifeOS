import type { Metadata } from "next";
import { SelectedGoal } from "@/components/goals/goals-browser";
import { requirePageSession } from "@/server/auth";

export const metadata: Metadata = { title: "Цели" };

// The list has a default goal panel on wide screens. The board opens a panel after selecting a goal.
export default async function GoalsPage() {
  await requirePageSession("/goals");
  return <SelectedGoal />;
}
