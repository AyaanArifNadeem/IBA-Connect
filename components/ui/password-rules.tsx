import { Check, Circle } from "lucide-react";
import { passwordRuleResults } from "@/lib/validation/password-rules";

/**
 * The password rules, shown under a password field. Each rule gets a tick when it is met.
 * One component for Register, Reset password, Change password and the alumni sign-up.
 */
export function PasswordRules({ password, id }: { password: string; id?: string }) {
  return (
    <ul id={id} aria-label="Password rules" className="ml-1 space-y-0.5 text-xs">
      {passwordRuleResults(password).map((rule) => (
        <li
          key={rule.id}
          data-rule={rule.id}
          data-met={rule.met}
          className={`flex items-center gap-1.5 ${rule.met ? "text-emerald-700 dark:text-emerald-400" : "text-gray-500 dark:text-muted-foreground"}`}
        >
          {rule.met ? <Check aria-hidden className="size-3.5" /> : <Circle aria-hidden className="size-3" />}
          <span>{rule.label}</span>
          <span className="sr-only">{rule.met ? " (done)" : " (not done yet)"}</span>
        </li>
      ))}
    </ul>
  );
}
