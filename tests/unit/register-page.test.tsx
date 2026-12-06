import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Register from "@/app/(auth)/register/page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("Register page", () => {
  it("TC-170: the agreement checkbox is tied to its words, so it has a name and clicking the words ticks it", async () => {
    const user = userEvent.setup();
    render(<Register />);
    const box = screen.getByRole("checkbox", { name: "I agree to the community rules" });
    expect(box).not.toBeChecked();
    await user.click(screen.getByText("I agree to the"));
    expect(box).toBeChecked();
  });

  it("TC-178: community rules is a link that opens the rules page in a new tab, and following it does not tick the box", async () => {
    const user = userEvent.setup();
    render(<Register />);
    const link = screen.getByRole("link", { name: "community rules" });
    expect(link).toHaveAttribute("href", "/rules");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    link.addEventListener("click", (e) => e.preventDefault()); // do not navigate in the test
    await user.click(link);
    expect(screen.getByRole("checkbox", { name: /community rules/ })).not.toBeChecked();
  });

  it("TC-179: refuses to create the account when the rules are not agreed, without calling the server", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<Register />);
    await user.type(screen.getByPlaceholderText("Ahsan Haris"), "Sara Raza");
    await user.type(screen.getByPlaceholderText("name@khi.iba.edu.pk"), "sara@khi.iba.edu.pk");
    const [password, confirm] = document.querySelectorAll<HTMLInputElement>("input[type='password']");
    await user.type(password, "Str0ng!Pass");
    await user.type(confirm, "Str0ng!Pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("You must agree to the community rules")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("TC-183: shows the password rules under the password field from the start and ticks them as they are met", async () => {
    const user = userEvent.setup();
    render(<Register />);
    const rules = screen.getByRole("list", { name: "Password rules" });
    expect(rules.querySelectorAll("[data-met='true']")).toHaveLength(0);
    const [password] = document.querySelectorAll<HTMLInputElement>("input[type='password']");
    await user.type(password, "Abcdef1!");
    expect(rules.querySelectorAll("[data-met='true']")).toHaveLength(6);
  });
});
