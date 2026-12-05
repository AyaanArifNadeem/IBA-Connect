import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MicrosoftSignInInfoPage from "@/app/(auth)/sign-in/microsoft/page";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({ redirect: (path: string) => redirect(path) }));

afterEach(() => {
  vi.unstubAllEnvs();
  redirect.mockReset();
});

describe("Microsoft sign-in info page (US1.1)", () => {
  it("explains why Microsoft sign-in is not available when the flag is off", () => {
    vi.stubEnv("NEXT_PUBLIC_MICROSOFT_SIGNIN_ENABLED", "false");
    render(<MicrosoftSignInInfoPage />);
    expect(screen.getByRole("heading", { name: "Microsoft sign-in is not available yet." })).toBeInTheDocument();
    expect(screen.getByText(/insufficient privileges/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/sign-in");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends people back to sign-in when the flag is on", () => {
    vi.stubEnv("NEXT_PUBLIC_MICROSOFT_SIGNIN_ENABLED", "true");
    render(<MicrosoftSignInInfoPage />);
    expect(redirect).toHaveBeenCalledWith("/sign-in");
  });
});
