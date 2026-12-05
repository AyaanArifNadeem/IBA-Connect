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
    await user.click(screen.getByText("I agree to the community rules"));
    expect(box).toBeChecked();
  });
});
