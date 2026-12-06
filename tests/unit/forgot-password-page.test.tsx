import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ForgotPassword from "@/app/(auth)/forgot-password/page";

let query = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: (props: { alt: string }) => <span role="img" aria-label={props.alt} /> }));
beforeEach(() => {
  query = "";
});

describe("Forgot password page (BUG-8)", () => {
  it("TC-191: says the reset link has expired when it arrives with error=expired", () => {
    query = "error=expired";
    render(<ForgotPassword />);
    expect(screen.getByRole("alert")).toHaveTextContent("This reset link has expired. Enter your email to get a new one.");
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeInTheDocument();
  });

  it("TC-192: says the reset link is not valid when it arrives with error=invalid", () => {
    query = "error=invalid";
    render(<ForgotPassword />);
    expect(screen.getByRole("alert")).toHaveTextContent("This reset link is not valid. Enter your email to get a new one.");
  });

  it("TC-193: shows no message when the page is opened normally or with an unknown error", () => {
    render(<ForgotPassword />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    query = "error=something";
    render(<ForgotPassword />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
