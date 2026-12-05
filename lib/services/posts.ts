import "server-only";
import { z } from "zod";
import { ApiError, badRequest, conflict, notFound, validationFailed } from "@/lib/api/errors";
import { BODY_MAX, POST_LIFETIME_DAYS, POST_TYPE_SLUGS, POST_TYPES, TITLE_MAX, type PostTypeValue } from "@/lib/board";
import { DEPARTMENTS } from "@/lib/constants/academics";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { ConnectionStatus, PostStatus, UserStatus } from "@/lib/generated/prisma/enums";
import { enforceRateLimit } from "@/lib/rate-limit";
import { relationship, sendRequest } from "./connections";

/** A need post (FR4.1): type, title and details required; an optional course OR department tag. */
export const postSchema = z
  .object({
    type: z.enum(POST_TYPES, { error: "Choose the kind of help you need" }),
    title: z.string().trim().min(3, "Give your post a title").max(TITLE_MAX, `The title can be at most ${TITLE_MAX} characters`),
    body: z.string().trim().min(1, "Add some details").max(BODY_MAX, `The details can be at most ${BODY_MAX.toLocaleString("en")} characters`),
    course: z.string().trim().toUpperCase().max(12).nullish().transform((v) => v || null),
    department: z.enum(DEPARTMENTS, { error: "Unknown department" }).nullish().transform((v) => v ?? null),
  })
  .refine((p) => !(p.course && p.department), {
    path: ["department"],
    message: "Tag a course or a department, not both",
  });

export type PostInput = z.infer<typeof postSchema>;

/** Look up the course tag; it must be on the course list and not retired. */
export async function resolveCourseTag(code: string | null): Promise<string | null> {
  if (!code) return null;
  const course = await db.course.findFirst({ where: { code, retiredAt: null }, select: { id: true } });
  if (!course) throw validationFailed([{ path: "course", message: "Choose a course from the list" }]);
  return course.id;
}

/** Publish a post (FR4.1). It is open to every verified member and expires after 14 days (FR4.4). */
export async function createPost(authorId: string, input: PostInput, now = new Date()) {
  const courseId = await resolveCourseTag(input.course);
  await enforceRateLimit({
    key: `post:${authorId}`,
    limit: 10,
    windowMs: 86_400_000,
    userId: authorId,
    message: "You can publish up to 10 posts a day.",
  });
  return db.post.create({
    data: {
      authorId,
      type: input.type,
      title: input.title,
      body: input.body,
      courseId,
      departmentTag: input.department,
      createdAt: now,
      expiresAt: new Date(now.getTime() + POST_LIFETIME_DAYS * 86_400_000),
    },
  });
}

// ------------------------------------------------------------------ browse (FR4.2)

export const BOARD_PAGE_SIZE = 20;

const slugToType = Object.fromEntries(Object.entries(POST_TYPE_SLUGS).map(([type, slug]) => [slug, type])) as Record<string, PostTypeValue>;

export const boardQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  type: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      const type = slugToType[v];
      if (!type) ctx.addIssue({ code: "custom", message: "Unknown post type" });
      return type;
    }),
  course: z.string().trim().toUpperCase().max(12).optional(),
  department: z.enum(DEPARTMENTS, { error: "Unknown department" }).optional(),
  q: z.string().trim().max(100, "Search is too long").optional(),
});

export type BoardQuery = z.infer<typeof boardQuerySchema>;

/** Open means not closed and not yet expired (FR4.4). Expiry is checked at read time, so no job is needed. */
export const openPostWhere = (now = new Date()): Prisma.PostWhereInput => ({ status: PostStatus.OPEN, expiresAt: { gt: now } });

/** Open posts from active members, newest first, filtered by type, tag and words (FR4.2, US4.2). */
export async function listOpenPosts(viewerId: string, query: BoardQuery, now = new Date()) {
  const words = (query.q ?? "").split(/\s+/).filter((w) => w.length >= 2).slice(0, 6);
  const where: Prisma.PostWhereInput = {
    AND: [
      openPostWhere(now),
      { author: { status: UserStatus.ACTIVE, deletedAt: null } },
      query.type ? { type: query.type } : {},
      query.course ? { course: { code: query.course } } : {},
      query.department ? { departmentTag: query.department } : {},
      ...words.map((w) => ({ OR: [{ title: { contains: w, mode: "insensitive" as const } }, { body: { contains: w, mode: "insensitive" as const } }] })),
    ],
  };
  const [total, rows, connected] = await Promise.all([
    db.post.count({ where }),
    db.post.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * BOARD_PAGE_SIZE,
      take: BOARD_PAGE_SIZE,
      include: {
        author: { select: { id: true, name: true, avatarPath: true } },
        course: { select: { code: true } },
        _count: { select: { responses: true } },
        responses: { where: { responderId: viewerId }, select: { id: true }, take: 1 },
      },
    }),
    // Authors the viewer is already connected to: a reply to them is a chat message, not a new request
    db.connection.findMany({
      where: { status: ConnectionStatus.ACCEPTED, OR: [{ requesterId: viewerId }, { recipientId: viewerId }] },
      select: { id: true, requesterId: true, recipientId: true },
    }),
  ]);
  const chatWith = new Map(connected.map((c) => [c.requesterId === viewerId ? c.recipientId : c.requesterId, c.id]));
  return {
    page: query.page,
    pages: Math.max(1, Math.ceil(total / BOARD_PAGE_SIZE)),
    total,
    posts: rows.map((p) => ({
      id: p.id,
      type: p.type as PostTypeValue,
      title: p.title,
      body: p.body,
      courseCode: p.course?.code ?? null,
      departmentTag: p.departmentTag,
      createdAt: p.createdAt.toISOString(),
      expiresAt: p.expiresAt.toISOString(),
      author: { id: p.author.id, name: p.author.name, avatarPath: p.author.avatarPath },
      mine: p.authorId === viewerId,
      responses: p._count.responses,
      respondedByMe: p.responses.length > 0,
      /** The private chat with the author, when the viewer is already connected to them (BUG-1) */
      chatId: chatWith.get(p.authorId) ?? null,
    })),
  };
}

export type BoardPost = Awaited<ReturnType<typeof listOpenPosts>>["posts"][number];

// ------------------------------------------------------------- respond (FR4.3)

export const responseSchema = z.object({
  message: z.string().trim().min(1, "Write a short reply").max(300, "The reply can be at most 300 characters"),
});

/**
 * Respond to a post (FR4.3, US4.3): opens a connection request to the author carrying the post,
 * with the same limits, cooldown and block rules as any request (FR3.1).
 */
export async function respondToPost(responder: { id: string; name: string }, postId: string, message: string, now = new Date()) {
  // Independent reads, run together; the rules below are applied in the original order
  const [post, existing] = await Promise.all([
    db.post.findFirst({
      where: { id: postId, author: { status: UserStatus.ACTIVE, deletedAt: null } },
      select: { id: true, authorId: true, title: true, status: true, expiresAt: true },
    }),
    db.postResponse.findUnique({ where: { postId_responderId: { postId, responderId: responder.id } } }),
  ]);
  if (!post) throw notFound("This post could not be found.");
  if (post.authorId === responder.id) throw badRequest("You cannot respond to your own post.");
  if (post.status !== PostStatus.OPEN || post.expiresAt <= now) throw conflict("This post is closed and no longer takes responses.");
  if (existing) throw conflict("You already responded to this post.");

  // Already connected: the reply belongs in their chat, not in a new request (the board offers a Message link instead)
  const rel = await relationship(responder.id, post.authorId, now);
  if (rel.state === "connected") throw conflict("You are already connected to this member. Reply in your chat with them.");

  const { connection, remaining } = await sendRequest(
    responder,
    { recipientId: post.authorId, note: message, originPostId: post.id, postTitle: post.title },
    now,
  );
  try {
    const response = await db.postResponse.create({
      data: { postId, responderId: responder.id, message, connectionId: connection.id, createdAt: now },
    });
    return { response, connection, remaining };
  } catch (err) {
    // Responded twice at the same moment: keep one response and drop the extra request
    await db.connection.delete({ where: { id: connection.id } }).catch(() => {});
    if (typeof err === "object" && err && "code" in err && err.code === "P2002") throw conflict("You already responded to this post.");
    throw err;
  }
}

// ----------------------------------------------------- my posts, close and expire (FR4.4)

export type PostState = "open" | "closed" | "expired";

/** A post is open until it is closed or its 14 days run out (FR4.4). */
export function postState(p: { status: PostStatus; expiresAt: Date }, now = new Date()): PostState {
  // A post hidden by an administrator can no longer be edited or closed (FR8.2)
  if (p.status === PostStatus.CLOSED || p.status === PostStatus.HIDDEN) return "closed";
  return p.expiresAt <= now ? "expired" : "open";
}

/** The author's posts, newest first, with their state (wireframe P12, left column). */
export async function listMyPosts(authorId: string, now = new Date()) {
  const rows = await db.post.findMany({
    where: { authorId, status: { not: PostStatus.HIDDEN } },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { responses: true } } },
    take: 100,
  });
  return rows.map((p) => ({
    id: p.id,
    type: p.type as PostTypeValue,
    title: p.title,
    state: postState(p, now),
    expiresAt: p.expiresAt.toISOString(),
    responses: p._count.responses,
  }));
}

export type MyPostSummary = Awaited<ReturnType<typeof listMyPosts>>[number];

/**
 * One of the author's posts with every response (US4.4, US4.5): responses stay visible to the
 * author after the post is closed or expires. Other members get 404.
 */
export async function getMyPost(authorId: string, postId: string, now = new Date()) {
  const p = await db.post.findFirst({
    where: { id: postId, authorId, status: { not: PostStatus.HIDDEN } },
    include: {
      course: { select: { code: true } },
      responses: {
        orderBy: { createdAt: "desc" },
        include: {
          responder: { select: { id: true, name: true, avatarPath: true, deletedAt: true } },
          connection: { select: { id: true, status: true } },
        },
      },
    },
  });
  if (!p) throw notFound("This post could not be found.");
  return {
    id: p.id,
    type: p.type as PostTypeValue,
    title: p.title,
    body: p.body,
    courseCode: p.course?.code ?? null,
    departmentTag: p.departmentTag,
    state: postState(p, now),
    expiresAt: p.expiresAt.toISOString(),
    closedAt: p.closedAt?.toISOString() ?? null,
    responses: p.responses.map((r) => ({
      id: r.id,
      message: r.message,
      createdAt: r.createdAt.toISOString(),
      responder: { id: r.responder.id, name: r.responder.deletedAt ? "Deleted member" : r.responder.name, avatarPath: r.responder.deletedAt ? null : r.responder.avatarPath },
      connectionId: r.connection.id,
      connectionStatus: r.connection.status,
    })),
  };
}

export type MyPost = Awaited<ReturnType<typeof getMyPost>>;

/** Close a post early (FR4.4, US4.4). Only the author, only while it is open. */
export async function closePost(authorId: string, postId: string, now = new Date()) {
  const p = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, status: true, expiresAt: true } });
  if (!p) throw notFound("This post could not be found.");
  if (p.authorId !== authorId) throw new ApiError(403, "forbidden", "Only the author can close this post.");
  if (postState(p, now) !== "open") throw conflict("This post is already closed.");
  return db.post.update({ where: { id: postId }, data: { status: PostStatus.CLOSED, closedAt: now } });
}

// ------------------------------------------------------------------ edit (FR4.5)

/** Edit: title, details and tag; the type cannot change. */
export const postEditSchema = z
  .object({
    title: z.string().trim().min(3, "Give your post a title").max(TITLE_MAX, `The title can be at most ${TITLE_MAX} characters`),
    body: z.string().trim().min(1, "Add some details").max(BODY_MAX, `The details can be at most ${BODY_MAX.toLocaleString("en")} characters`),
    course: z.string().trim().toUpperCase().max(12).nullish().transform((v) => v || null),
    department: z.enum(DEPARTMENTS, { error: "Unknown department" }).nullish().transform((v) => v ?? null),
  })
  .strict()
  .refine((p) => !(p.course && p.department), { path: ["department"], message: "Tag a course or a department, not both" });

/** Edit your own open post (FR4.5). Closed and expired posts cannot be edited. */
export async function editPost(authorId: string, postId: string, input: z.infer<typeof postEditSchema>, now = new Date()) {
  const p = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, status: true, expiresAt: true } });
  if (!p) throw notFound("This post could not be found.");
  if (p.authorId !== authorId) throw new ApiError(403, "forbidden", "Only the author can edit this post.");
  if (postState(p, now) !== "open") throw conflict("Closed and expired posts cannot be edited.");
  const courseId = await resolveCourseTag(input.course);
  return db.post.update({
    where: { id: postId },
    data: { title: input.title, body: input.body, courseId, departmentTag: input.department },
  });
}
