/** The characters that count as a special character (the server uses the same list). */
export const PASSWORD_SPECIAL = /[!@#$%^&*()_\-=[\]{};':"\\|,.<>/?`~+]/;

export const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { id: "upper", label: "An uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
  { id: "lower", label: "A lowercase letter", test: (p: string) => /[a-z]/.test(p) },
  { id: "number", label: "A number", test: (p: string) => /\d/.test(p) },
  { id: "special", label: "A special character, like ! or @", test: (p: string) => PASSWORD_SPECIAL.test(p) },
  { id: "spaces", label: "No spaces", test: (p: string) => p.length > 0 && !/\s/.test(p) },
] as const;

export function passwordRuleResults(password: string) {
  return PASSWORD_RULES.map((rule) => ({ id: rule.id, label: rule.label, met: rule.test(password) }));
}

export function passwordMeetsRules(password: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(password));
}
