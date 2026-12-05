/** Report constants shared by server and client (FR8.1). */
export const REPORT_TARGETS = ["PROFILE", "MESSAGE", "POST", "FILE", "GROUP", "GROUP_MESSAGE"] as const;
export type ReportTargetValue = (typeof REPORT_TARGETS)[number];

export const REPORT_TARGET_LABELS: Record<ReportTargetValue, string> = {
  PROFILE: "Profile",
  MESSAGE: "Message",
  POST: "Need post",
  FILE: "Group file",
  GROUP: "Group",
  GROUP_MESSAGE: "Group message",
};

export const REPORT_REASON_MAX = 500;
export const WARNING_MAX = 500;
