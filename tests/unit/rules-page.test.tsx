import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RulesPage from "@/app/rules/page";
import { isProtectedPath } from "@/lib/supabase/proxy";

vi.mock("next/image", () => ({ default: (props: { alt: string }) => <span role="img" aria-label={props.alt} /> }));

describe("Community rules page (BUG-7)", () => {
  it("TC-177: lists the seven rules and what happens when they are broken, and is a public page", () => {
    render(<RulesPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Community rules" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    expect(screen.getByText("Be respectful.")).toBeInTheDocument();
    expect(screen.getByText(/Don't share exam papers or answers to graded work/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What happens if rules are broken" })).toBeInTheDocument();
    expect(screen.getByText(/A suspended member can't sign in until an admin reinstates them\./)).toBeInTheDocument();
    expect(isProtectedPath("/rules")).toBe(false);
  });
});
