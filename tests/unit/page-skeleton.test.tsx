import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageSkeleton } from "@/components/layout/page-skeleton";

describe("PageSkeleton", () => {
  it("shows a busy placeholder that a screen reader announces as loading, for each layout", () => {
    for (const variant of ["cards", "list", "detail"] as const) {
      const { unmount } = render(<PageSkeleton variant={variant} />);
      const status = screen.getByRole("status");
      expect(status).toHaveAttribute("aria-busy", "true");
      expect(screen.getByText("Loading…")).toBeInTheDocument();
      expect(status.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(2);
      unmount();
    }
  });
});
