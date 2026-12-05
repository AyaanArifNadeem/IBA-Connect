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

/**
 * The secret from whatever a person pastes: a full invite link, or just the secret.
 * Returns null when it does not look like either.
 */
export function inviteTokenFromInput(input: string): string | null {
  const text = input.trim();
  const fromLink = /\/groups\/join\/([A-Za-z0-9_-]{20,100})(?:[/?#]|$)/.exec(text);
  if (fromLink) return fromLink[1];
  return /^[A-Za-z0-9_-]{20,100}$/.test(text) ? text : null;
}
