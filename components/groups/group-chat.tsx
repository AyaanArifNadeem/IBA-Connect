"use client";

import { Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ReportButton } from "@/components/reports/report-button";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getJson, postJson } from "@/lib/client/api";
import type { GroupChatMessage } from "@/lib/services/group-messages";
import { cn } from "@/lib/utils";

export const MESSAGE_MAX = 2000;
/** A poll that has been running longer than this is assumed lost, so polling can continue. */
const POLL_STALE_MS = 15_000;

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Merge new messages in, by id, keeping time order (a hidden message replaces its earlier copy). */
export function mergeGroupMessages(current: GroupChatMessage[], incoming: GroupChatMessage[]): GroupChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  incoming.forEach((m) => byId.set(m.id, m));
  return [...byId.values()].sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.id.localeCompare(b.id));
}

type Props = { groupId: string; groupName: string; initialMessages: GroupChatMessage[]; pollMs?: number };

/** The group chat: same rules as the private chat. Text only, 2,000 characters, new messages by polling (FR5.6, US5.5). */
export function GroupChat({ groupId, groupName, initialMessages, pollMs = 5000 }: Props) {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const latest = useRef(initialMessages.at(-1)?.sentAt);
  const pollStartedAt = useRef<number | null>(null);

  useEffect(() => {
    latest.current = messages.at(-1)?.sentAt;
    bottom.current?.scrollIntoView?.({ block: "end" });
  }, [messages]);

  const poll = useCallback(async () => {
    // One poll at a time, as in the private chat
    const startedAt = pollStartedAt.current;
    if (startedAt !== null && Date.now() - startedAt < POLL_STALE_MS) return;
    const token = Date.now();
    pollStartedAt.current = token;
    try {
      const after = latest.current ? `?after=${encodeURIComponent(latest.current)}` : "";
      const result = await getJson<GroupChatMessage[]>(`/api/v1/groups/${groupId}/messages${after}`);
      if (result.ok && result.data.length) setMessages((m) => mergeGroupMessages(m, result.data));
    } finally {
      if (pollStartedAt.current === token) pollStartedAt.current = null;
    }
  }, [groupId]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, pollMs);
    const onVisible = () => document.visibilityState === "visible" && void poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [poll, pollMs]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = draft.trim();
    if (!body) return;
    if (body.length > MESSAGE_MAX) return setError(`A message can be at most ${MESSAGE_MAX.toLocaleString("en")} characters`);
    setSending(true);
    const result = await postJson<GroupChatMessage>(`/api/v1/groups/${groupId}/messages`, { body });
    setSending(false);
    if (!result.ok) {
      const details = result.error.details as { message: string }[] | undefined;
      return setError(details?.[0]?.message ?? result.error.message);
    }
    setDraft("");
    setError(null);
    setMessages((m) => mergeGroupMessages(m, [result.data]));
  }

  return (
    <section className="flex h-[calc(100dvh-17rem)] min-h-[22rem] flex-col rounded-xl border bg-card" aria-label={`Chat in ${groupName}`}>
      <div className="flex-1 space-y-2 overflow-y-auto p-3" role="log" aria-live="polite" aria-label="Messages">
        {messages.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No messages yet. Say hello to the group!</p> : null}
        {messages.map((m) => (
          <div key={m.id} className={cn("flex items-center gap-1", m.mine ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words",
                m.hidden
                  ? "border border-dashed text-muted-foreground italic"
                  : m.mine
                    ? "rounded-br-sm bg-primary text-primary-foreground"
                    : "rounded-bl-sm border bg-background",
              )}
            >
              <span className={cn("mb-0.5 block text-xs font-semibold", m.mine && !m.hidden && "text-primary-foreground/80")}>{m.mine ? "You" : m.senderName}</span>
              {m.body}
              <span className={cn("mt-1 block text-right text-[10px]", m.mine && !m.hidden ? "text-primary-foreground/70" : "text-muted-foreground")}>
                <time dateTime={m.sentAt}>{clock(m.sentAt)}</time>
              </span>
            </div>
            {!m.mine && !m.hidden ? (
              <ReportButton targetType="GROUP_MESSAGE" targetId={m.id} what="this message" variant="ghost" label="Report" className="opacity-60 hover:opacity-100 focus-visible:opacity-100" />
            ) : null}
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form onSubmit={send} className="space-y-1 border-t p-3" noValidate>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex items-end gap-2">
          <Textarea
            rows={2}
            value={draft}
            aria-label="Message"
            placeholder="Write a message to the group"
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) void send(e);
            }}
          />
          <Button type="submit" disabled={sending} aria-label="Send message">
            <Send aria-hidden /> Send
          </Button>
        </div>
        <p className="text-right text-xs text-muted-foreground">
          {draft.length}/{MESSAGE_MAX}
        </p>
      </form>
    </section>
  );
}
