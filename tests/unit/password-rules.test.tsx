import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PasswordRules } from "@/components/ui/password-rules";
import { passwordMeetsRules, passwordRuleResults } from "@/lib/validation/password-rules";
import { passwordSchema } from "@/lib/validation/auth";

const metIds = (password: string) => passwordRuleResults(password).filter((r) => r.met).map((r) => r.id);

describe("password rules (BUG-9)", () => {
  it("TC-184: ticks each rule as the password meets it", () => {
    expect(metIds("")).toEqual([]);
    expect(metIds("abc")).toEqual(["lower", "spaces"]);
    expect(metIds("ABCDEFGH")).toEqual(["length", "upper", "spaces"]);
    expect(metIds("Abcdef1!")).toEqual(["length", "upper", "lower", "number", "special", "spaces"]);
  });

  it("TC-185: a space breaks the no spaces rule", () => {
    expect(metIds("Abcdef1! x")).not.toContain("spaces");
    expect(passwordMeetsRules("Abcdef1! x")).toBe(false);
  });

  it("TC-186: agrees with the server check for the same passwords", () => {
    for (const p of ["", "abc12", "Abcdef1", "abcdefg1!", "ABCDEFG1!", "Abcdefgh!", "Abcdefg1", "Abcdef1#", "Abcdef1~", "Abcd ef1!", "Str0ng!Pass"]) {
      expect(passwordMeetsRules(p), p).toBe(passwordSchema.safeParse(p).success);
    }
  });

  it("TC-187: the shared list shows every rule with its state for a screen reader", () => {
    const { rerender } = render(<PasswordRules password="" />);
    const list = screen.getByRole("list", { name: "Password rules" });
    expect(list.querySelectorAll("li")).toHaveLength(6);
    expect(screen.getAllByText(/\(not done yet\)/)).toHaveLength(6);
    rerender(<PasswordRules password="Abcdef1!" />);
    expect(screen.getAllByText(/\(done\)/)).toHaveLength(6);
    expect(screen.getByText("At least 8 characters")).toBeInTheDocument();
  });
});
