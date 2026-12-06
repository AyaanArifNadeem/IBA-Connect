import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ResetPassword from "@/app/(auth)/reset-password/page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: (props: { alt: string }) => <span role="img" aria-label={props.alt} /> }));

describe("Reset password page (BUG-9)", () => {
  it("TC-195: shows the password rules, ticks them as they are met, and refuses a password that breaks them", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<ResetPassword />);
    const rules = screen.getByRole("list", { name: "Password rules" });
    expect(rules.querySelectorAll("[data-met='true']")).toHaveLength(0);
    const [password, confirm] = document.querySelectorAll<HTMLInputElement>("input[type='password']");
    await user.type(password, "alllowercase");
    await user.type(confirm, "alllowercase");
    expect(rules.querySelector("[data-rule='lower']")).toHaveAttribute("data-met", "true");
    expect(rules.querySelector("[data-rule='number']")).toHaveAttribute("data-met", "false");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByText("Password does not meet all the rules")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.clear(password);
    await user.type(password, "Abcdef1!");
    expect(rules.querySelectorAll("[data-met='true']")).toHaveLength(6);
    vi.unstubAllGlobals();
  });
});
