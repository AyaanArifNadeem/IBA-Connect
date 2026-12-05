/** Group constants shared by server and client (FR5.1). */
export const GROUP_TYPES = ["STUDY", "PROJECT"] as const;
export type GroupTypeValue = (typeof GROUP_TYPES)[number];

/** The label changes no behaviour (US5.1). */
export const GROUP_TYPE_LABELS: Record<GroupTypeValue, string> = {
  STUDY: "Study group",
  PROJECT: "Project group",
};

export const GROUP_NAME_MAX = 100;
export const GROUP_DESCRIPTION_MAX = 500;
