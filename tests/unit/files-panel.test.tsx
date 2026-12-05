import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FilesPanel, type GroupFileView } from "@/components/groups/files-panel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const uploadToSignedUrl = vi.fn();
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from: () => ({ uploadToSignedUrl }) } }) }));

const fetchMock = vi.fn();
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  uploadToSignedUrl.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const files: GroupFileView[] = [
  { id: "f1", name: "notes.pdf", mimeType: "application/pdf", sizeBytes: 2048, createdAt: "2026-12-01T10:00:00Z", uploadedBy: "Sara Khan", canDelete: true, mine: true },
  { id: "f2", name: "slides.pptx", mimeType: "x", sizeBytes: 3 * 1024 * 1024, createdAt: "2026-12-02T10:00:00Z", uploadedBy: "Bilal Ahmed", canDelete: false, mine: false },
];
const pick = (file: File) => userEvent.upload(screen.getByLabelText("Choose a file to upload"), file, { applyAccept: false });

describe("FilesPanel (FR6.1 to FR6.3, P14)", () => {
  it("lists files with size, uploader and date, and Delete only where allowed", () => {
    render(<FilesPanel groupId="g1" files={files} />);
    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
    expect(screen.getByText(/2 KB · Sara Khan · 1 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete notes.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete slides.pptx" })).not.toBeInTheDocument();
  });

  it("TC-130: stops an unsupported or empty file before any request", async () => {
    render(<FilesPanel groupId="g1" files={[]} />);
    await pick(new File(["x"], "setup.exe"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/PDF, DOCX, PPTX/);
    await pick(new File([], "empty.pdf"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/empty/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uploads in three steps: start, send to storage, check", async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, { data: { id: "f9", bucket: "group-files", path: "g1/f9.pdf", token: "tok", contentType: "application/pdf" } }))
      .mockResolvedValueOnce(json(200, { data: { id: "f9" } }));
    uploadToSignedUrl.mockResolvedValue({ error: null });
    render(<FilesPanel groupId="g1" files={[]} />);
    const file = new File(["%PDF-1.7"], "notes.pdf", { type: "application/pdf" });
    await pick(file);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: "notes.pdf", size: file.size });
    expect(uploadToSignedUrl).toHaveBeenCalledWith("g1/f9.pdf", "tok", file, { contentType: "application/pdf" });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/groups/g1/files/f9/complete");
  });

  it("shows the server's message when the real file type is wrong", async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, { data: { id: "f9", bucket: "group-files", path: "g1/f9.pdf", token: "tok", contentType: "application/pdf" } }))
      .mockResolvedValueOnce(json(400, { error: { code: "bad_request", message: "This file is not a real PDF file." } }));
    uploadToSignedUrl.mockResolvedValue({ error: null });
    render(<FilesPanel groupId="g1" files={[]} />);
    await pick(new File(["MZ"], "homework.pdf"));
    expect(await screen.findByText("This file is not a real PDF file.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("asks before deleting a file", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(204));
    render(<FilesPanel groupId="g1" files={files} />);
    await user.click(screen.getByRole("button", { name: "Delete notes.pdf" }));
    expect(fetchMock).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole("button", { name: "Delete" });
    await user.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/groups/g1/files/f1", expect.objectContaining({ method: "DELETE" }));
  });
});
