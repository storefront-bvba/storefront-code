import { useAtomValue } from "@effect/atom-react";
import type { UsageLimitDisplay } from "@t3tools/shared/usageLimitsDisplay";

import { usageLimitsShowUsedAtom } from "../../state/preferences";

/** How usage limits read on this device: the share left (the default) or the share used. */
export function useUsageLimitDisplay(): UsageLimitDisplay {
  return useAtomValue(usageLimitsShowUsedAtom) === true ? "used" : "remaining";
}
