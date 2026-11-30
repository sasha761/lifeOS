"use client";

import { useRouter } from "next/navigation";
import type { DomainKey, UserPreferences } from "@lifeos/contracts";
import { GoalWizard } from "./goal-wizard.tsx";
import type { DomainChoice } from "./shared.tsx";

type NewGoalProps = { domains: DomainChoice[]; preferences: UserPreferences; domainKey?: DomainKey };

/** Direct visit or refresh of /goals/new. */
export function NewGoalPage({ domains, preferences, domainKey }: NewGoalProps) {
  const router = useRouter();
  return <GoalWizard domains={domains} preferences={preferences} preset={domainKey} modal={false} close={() => router.replace("/goals")} />;
}

/** Client navigation keeps the page behind the wizard and restores it on close. */
export function NewGoalDialog({ domains, preferences, domainKey }: NewGoalProps) {
  const router = useRouter();
  return <GoalWizard domains={domains} preferences={preferences} preset={domainKey} modal close={() => router.back()} />;
}
