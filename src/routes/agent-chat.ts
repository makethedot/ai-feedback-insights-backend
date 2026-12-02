// Agent chat feedback (MTD-1960): the conversation behind a like / dislike on
// an Ask Dot reply, with the reply pointed at and every image in it.
//
// The feedback row names the conversation and the reply (`conversation_id`,
// `message_id`: the id the chat gave the reply in the browser, saved on the
// AgentMessage row as `clientMessageID`). Older rows put the conversation in
// the description as `[conversation: <id>]` and the reply's id in `task_id`;
// those ids often match no saved message, so the whole conversation is shown
// without a highlight.
//
// Conversations live in the main database (QA or prod, by the row's
// `production`). Tools that run in the background (render, recolor, try-on,
// Render 2.0, …) answer with a taskId only; the image they made is on that
// task's row in this database, so every taskId in a tool call is looked up.

import { asc, eq, inArray } from "drizzle-orm";
import { db, getMtdDb, type MtdDb } from "../db/connection.js";
import {
  imageGenerationTask,
  knitPatternTask,
  partPrintTask,
  quickEditTask,
  recolorTask,
  removeBackgroundTask,
  sketchGenerationTask,
  studioTask,
  upscaleTask,
  type Feedback,
} from "../db/schema.js";
import {
  agentConversation,
  agentMessage,
  board,
  user,
} from "../db/mtd-schema.js";

const LEGACY_CONVERSATION_RE = /^\s*\[conversation:\s*([^\]\s]+)\s*\]\s*/i;
const TEXT_MAX = 600;

export type AgentChatRef = {
  conversationId: string | null;
  messageId: string | null;
  // The feedback's own words, without the legacy `[conversation: …]` prefix.
  description: string | null;
};

export type AgentChatSummary = AgentChatRef & {
  found: boolean;
  // Not looked up: this environment's MTD database isn't configured.
  databaseMissing: boolean;
  conversationTitle: string | null;
  boardId: string | null;
  boardName: string | null;
  // The reply was found in the saved conversation.
  replyFound: boolean;
  userRequest: string | null;
  replyText: string | null;
  toolNames: string[];
  langfuseTraceIds: string[];
};

export type AgentTaskInfo = {
  taskId: string;
  kind: string;
  status: string | null;
  inputUrls: string[];
  outputUrl: string | null;
  prompt: string | null;
  error: string | null;
};

export type AgentTranscriptMessage = {
  id: string;
  clientMessageId: string | null;
  role: string;
  parts: unknown[];
  createdAt: string | null;
};

export type AgentChatTranscript = AgentChatSummary & {
  userEmail: string | null;
  messages: AgentTranscriptMessage[];
  // The `id` (in `messages`) of the reply the feedback is about.
  dislikedMessageId: string | null;
  tasks: Record<string, AgentTaskInfo>;
};

type MessageRow = typeof agentMessage.$inferSelect;
type ConversationRow = typeof agentConversation.$inferSelect;

export function prefixApiUrl(raw: unknown, production: boolean): string | null {
  if (!raw) return null;
  const url = String(raw);
  if (url.startsWith("/api")) {
    const host = production
      ? "https://app.makethedot.com"
      : "https://qa.makethedot.com";
    return `${host}${url}`;
  }
  return url;
}

export function agentChatRef(item: Feedback): AgentChatRef {
  const legacy = item.description?.match(LEGACY_CONVERSATION_RE);
  const description = item.description
    ? item.description.replace(LEGACY_CONVERSATION_RE, "").trim() || null
    : null;
  return {
    conversationId: item.conversationId ?? legacy?.[1] ?? null,
    // Older rows sent the reply's id as task_id.
    messageId: item.messageId ?? item.taskId ?? null,
    description,
  };
}

// ── Saved rows ──────────────────────────────────────────────────────────────

// A turn paused on an askUser chip is saved, then saved again when it
// finishes; both rows are kept. Same rule as the chat drawer
// (mtd2 drop-snapshot-rows.ts): an assistant row whose tool calls all appear
// in a fuller row is a snapshot, and is dropped.
function dropSnapshotRows(rows: MessageRow[]): MessageRow[] {
  type Copy = { index: number; ids: Set<string>; partCount: number };
  const copies: Copy[] = rows.map((row, index) => ({
    index,
    ids: row.role === "assistant" ? toolCallIds(row.parts) : new Set<string>(),
    partCount: Array.isArray(row.parts) ? row.parts.length : 0,
  }));
  const holders = new Map<string, Copy[]>();
  for (const copy of copies) {
    for (const id of copy.ids) {
      const list = holders.get(id);
      if (list) list.push(copy);
      else holders.set(id, [copy]);
    }
  }
  const isFuller = (a: Copy, b: Copy) => {
    if (a.ids.size !== b.ids.size) return a.ids.size > b.ids.size;
    if (a.partCount !== b.partCount) return a.partCount > b.partCount;
    return a.index > b.index;
  };
  const isSnapshot = (copy: Copy) => {
    const [first] = copy.ids;
    if (first === undefined) return false;
    return (holders.get(first) ?? []).some(
      (other) =>
        other !== copy &&
        [...copy.ids].every((id) => other.ids.has(id)) &&
        isFuller(other, copy),
    );
  };
  return rows.filter((_, index) => !isSnapshot(copies[index]));
}

type Part = Record<string, unknown> & { type?: unknown };

function partsOf(parts: unknown): Part[] {
  return Array.isArray(parts)
    ? parts.filter((p): p is Part => typeof p === "object" && p !== null)
    : [];
}

function isToolPart(part: Part): boolean {
  return (
    typeof part.type === "string" &&
    (part.type.startsWith("tool-") || part.type === "dynamic-tool")
  );
}

function toolName(part: Part): string {
  if (part.type === "dynamic-tool" && typeof part.toolName === "string")
    return part.toolName;
  return String(part.type).replace(/^tool-/, "");
}

function toolCallIds(parts: unknown): Set<string> {
  const ids = new Set<string>();
  for (const part of partsOf(parts)) {
    if (isToolPart(part) && typeof part.toolCallId === "string")
      ids.add(part.toolCallId);
  }
  return ids;
}

function textOf(parts: unknown): string | null {
  const text = partsOf(parts)
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text as string)
    .join("\n")
    .replace(/data:[^\s)]*/gi, "[image]")
    .trim();
  if (!text) return null;
  return text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text;
}

function traceIdsOf(metadata: unknown): string[] {
  const traces = (metadata as { langfuseTraces?: unknown } | null)
    ?.langfuseTraces;
  if (!traces || typeof traces !== "object") return [];
  return Object.keys(traces).filter((id) => /^[0-9a-f]{32}$/i.test(id));
}

// The disliked reply: the fullest row saved under its client id, or a row
// whose own id it is (a reopened chat gives messages their saved id).
function findReply(rows: MessageRow[], messageId: string | null) {
  if (!messageId) return null;
  const matches = rows.filter(
    (r) => r.clientMessageID === messageId || r.id === messageId,
  );
  return matches[matches.length - 1] ?? null;
}

type Loaded = {
  conversation: ConversationRow;
  rows: MessageRow[];
};

// Postgres "undefined_column"; postgres-js puts it on the error, drizzle may
// wrap that error as `cause`.
function isUndefinedColumn(err: unknown): boolean {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === "42703" || e?.cause?.code === "42703";
}

// A conversation's messages. "AgentMessage"."clientMessageID" arrives with a
// migration (agent_message_client_id) that an environment may not have yet:
// without it the rows load with no client id, so the reply falls back to
// matching by its own id instead of the whole lookup failing.
async function selectMessages(
  mtdDb: MtdDb,
  conversationIds: string[],
): Promise<MessageRow[]> {
  try {
    return await mtdDb
      .select()
      .from(agentMessage)
      .where(inArray(agentMessage.conversationID, conversationIds))
      .orderBy(asc(agentMessage.createdAt));
  } catch (err) {
    if (!isUndefinedColumn(err)) throw err;
    const rows = await mtdDb
      .select({
        id: agentMessage.id,
        conversationID: agentMessage.conversationID,
        role: agentMessage.role,
        parts: agentMessage.parts,
        metadata: agentMessage.metadata,
        createdAt: agentMessage.createdAt,
      })
      .from(agentMessage)
      .where(inArray(agentMessage.conversationID, conversationIds))
      .orderBy(asc(agentMessage.createdAt));
    return rows.map((row) => ({ ...row, clientMessageID: null }));
  }
}

async function loadConversations(
  production: boolean,
  conversationIds: string[],
): Promise<Map<string, Loaded>> {
  const result = new Map<string, Loaded>();
  const mtdDb = getMtdDb(production);
  if (!mtdDb || conversationIds.length === 0) return result;
  const [conversations, messages] = await Promise.all([
    mtdDb
      .select()
      .from(agentConversation)
      .where(inArray(agentConversation.id, conversationIds)),
    selectMessages(mtdDb, conversationIds),
  ]);
  for (const conversation of conversations) {
    result.set(conversation.id, {
      conversation,
      rows: dropSnapshotRows(
        messages.filter((m) => m.conversationID === conversation.id),
      ),
    });
  }
  return result;
}

async function boardNames(
  production: boolean,
  boardIds: string[],
): Promise<Map<string, string | null>> {
  const mtdDb = getMtdDb(production);
  if (!mtdDb || boardIds.length === 0) return new Map();
  const rows = await mtdDb
    .select()
    .from(board)
    .where(inArray(board.id, boardIds));
  return new Map(rows.map((b) => [b.id, b.name]));
}

function summarize(
  item: Feedback,
  ref: AgentChatRef,
  loaded: Loaded | undefined,
  boards: Map<string, string | null>,
): AgentChatSummary {
  const storedTraceIds = Array.isArray(item.langfuseTraceIds)
    ? item.langfuseTraceIds.filter((id) => typeof id === "string")
    : [];
  if (!loaded) {
    return {
      ...ref,
      found: false,
      databaseMissing: !getMtdDb(item.production),
      conversationTitle: null,
      boardId: null,
      boardName: null,
      replyFound: false,
      userRequest: null,
      replyText: null,
      toolNames: [],
      langfuseTraceIds: storedTraceIds,
    };
  }
  const { conversation, rows } = loaded;
  const reply = findReply(rows, ref.messageId);
  const replyIndex = reply ? rows.indexOf(reply) : -1;
  const request =
    replyIndex >= 0
      ? [...rows.slice(0, replyIndex)].reverse().find((r) => r.role === "user")
      : null;
  return {
    ...ref,
    found: true,
    databaseMissing: false,
    conversationTitle: conversation.title,
    boardId: conversation.boardID,
    boardName: conversation.boardID
      ? (boards.get(conversation.boardID) ?? null)
      : null,
    replyFound: Boolean(reply),
    userRequest: request ? textOf(request.parts) : null,
    replyText: reply ? textOf(reply.parts) : null,
    toolNames: reply
      ? [...new Set(partsOf(reply.parts).filter(isToolPart).map(toolName))]
      : [],
    langfuseTraceIds: storedTraceIds.length
      ? storedTraceIds
      : reply
        ? traceIdsOf(reply.metadata)
        : [],
  };
}

// The list: one summary per feedback row, for the sidebar and the AI export.
export async function fetchAgentChatSummaries(
  items: Feedback[],
): Promise<Record<string, AgentChatSummary>> {
  const result: Record<string, AgentChatSummary> = {};
  for (const production of [true, false]) {
    const group = items.filter((i) => i.production === production);
    if (group.length === 0) continue;
    const refs = new Map(group.map((i) => [i.id, agentChatRef(i)]));
    const conversationIds = [
      ...new Set(
        [...refs.values()]
          .map((r) => r.conversationId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const loaded = await loadConversations(production, conversationIds);
    const boards = await boardNames(production, [
      ...new Set(
        [...loaded.values()]
          .map((l) => l.conversation.boardID)
          .filter((id): id is string => Boolean(id)),
      ),
    ]);
    for (const item of group) {
      const ref = refs.get(item.id)!;
      result[item.id] = summarize(
        item,
        ref,
        ref.conversationId ? loaded.get(ref.conversationId) : undefined,
        boards,
      );
    }
  }
  return result;
}

// ── Background tasks ────────────────────────────────────────────────────────

// Every taskId in a tool call's input or output (`taskId`, `taskIds`, at any
// depth: tryOn's views[].taskId, swapPlanPrints' started[].taskId, …).
function collectTaskIds(value: unknown, into: Set<string>, depth = 0) {
  if (depth > 8 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const v of value) collectTaskIds(v, into, depth + 1);
    return;
  }
  for (const [key, v] of Object.entries(value)) {
    if (key === "taskId" && typeof v === "string" && v) into.add(v);
    else if (key === "taskIds" && Array.isArray(v)) {
      for (const id of v) if (typeof id === "string" && id) into.add(id);
    } else collectTaskIds(v, into, depth + 1);
  }
}

async function fetchTasks(
  taskIds: string[],
  production: boolean,
): Promise<Record<string, AgentTaskInfo>> {
  if (taskIds.length === 0) return {};
  const url = (raw: unknown) => prefixApiUrl(raw, production);
  const urls = (...raw: unknown[]) =>
    raw
      .flat()
      .map(url)
      .filter((u): u is string => Boolean(u));

  const [
    renders,
    quickEdits,
    recolors,
    upscales,
    studios,
    partPrints,
    knits,
    sketches,
    removeBgs,
  ] = await Promise.all([
    db
      .select()
      .from(imageGenerationTask)
      .where(inArray(imageGenerationTask.taskId, taskIds)),
    db
      .select()
      .from(quickEditTask)
      .where(inArray(quickEditTask.taskId, taskIds)),
    db.select().from(recolorTask).where(inArray(recolorTask.taskId, taskIds)),
    db.select().from(upscaleTask).where(inArray(upscaleTask.taskId, taskIds)),
    db.select().from(studioTask).where(inArray(studioTask.taskId, taskIds)),
    db
      .select()
      .from(partPrintTask)
      .where(inArray(partPrintTask.taskId, taskIds)),
    db
      .select()
      .from(knitPatternTask)
      .where(inArray(knitPatternTask.taskId, taskIds)),
    db
      .select()
      .from(sketchGenerationTask)
      .where(inArray(sketchGenerationTask.taskId, taskIds)),
    db
      .select()
      .from(removeBackgroundTask)
      .where(inArray(removeBackgroundTask.taskId, taskIds)),
  ]);

  // Background removal last: a job can run it as a later step under the
  // same taskId, and the job's own row says more.
  const found: AgentTaskInfo[] = [
    ...renders.map((t) => ({
      taskId: t.taskId,
      kind: "render",
      status: t.status,
      inputUrls: urls(t.sketchS3Path),
      outputUrl: url(t.outputUrl),
      prompt: t.prompt,
      error: t.errorMessage,
    })),
    ...quickEdits.map((t) => ({
      taskId: t.taskId,
      kind: "quick edit",
      status: t.status,
      inputUrls: urls(t.inputImageUrl, t.referenceImageUrls ?? []),
      outputUrl: url(t.outputImageUrl),
      prompt: t.prompt,
      error: t.errorMessage,
    })),
    ...recolors.map((t) => ({
      taskId: t.taskId,
      kind: "recolor",
      status: t.status,
      inputUrls: urls(t.inputUrl),
      outputUrl: url(t.outputUrl),
      prompt: t.colors?.length ? t.colors.join(", ") : null,
      error: t.errorMessage,
    })),
    ...upscales.map((t) => ({
      taskId: t.taskId,
      kind: "upscale",
      status: t.status,
      inputUrls: urls(t.inputUrl),
      outputUrl: url(t.outputUrl),
      prompt: null,
      error: t.errorMessage,
    })),
    ...studios.map((t) => ({
      taskId: t.taskId,
      kind: [t.taskType ?? "try-on", t.view].filter(Boolean).join(" · "),
      status: t.status,
      inputUrls: urls(t.inputImage),
      outputUrl: url(t.tryOnImage),
      prompt: null,
      error: t.errorMessage,
    })),
    ...partPrints.map((t) => ({
      taskId: t.taskId,
      kind:
        [t.endpoint, t.skill].filter(Boolean).join(" · ") || "render 2.0",
      status: t.status,
      inputUrls: urls(t.garmentUrl),
      outputUrl: url(t.outputUrl),
      prompt: null,
      error: t.error,
    })),
    ...knits.map((t) => ({
      taskId: t.taskId,
      kind: "knit pattern",
      status: t.status,
      inputUrls: urls(t.garmentUrl),
      outputUrl: url(t.outputUrl),
      prompt: t.prompt,
      error: t.errorMessage,
    })),
    ...sketches.map((t) => ({
      taskId: t.taskId,
      kind: "sketch",
      status: t.status,
      inputUrls: urls(t.baseImageUrl ?? []),
      outputUrl: url(t.sketch),
      prompt: t.prompt,
      error: t.error,
    })),
    ...removeBgs.map((t) => ({
      taskId: t.taskId,
      kind: "remove background",
      status: t.status,
      inputUrls: urls(t.inputUrl),
      outputUrl: url(t.outputUrl),
      prompt: null,
      error: t.errorMessage,
    })),
  ];
  const result: Record<string, AgentTaskInfo> = {};
  for (const task of found) {
    if (!result[task.taskId]) result[task.taskId] = task;
  }
  return result;
}

// ── One feedback row ────────────────────────────────────────────────────────

export async function fetchAgentChatTranscript(
  item: Feedback,
): Promise<AgentChatTranscript> {
  const ref = agentChatRef(item);
  const loaded = ref.conversationId
    ? (await loadConversations(item.production, [ref.conversationId])).get(
        ref.conversationId,
      )
    : undefined;
  const boards = await boardNames(
    item.production,
    loaded?.conversation.boardID ? [loaded.conversation.boardID] : [],
  );
  const summary = summarize(item, ref, loaded, boards);
  if (!loaded) {
    return {
      ...summary,
      userEmail: null,
      messages: [],
      dislikedMessageId: null,
      tasks: {},
    };
  }

  const mtdDb = getMtdDb(item.production);
  const owner =
    mtdDb && loaded.conversation.userID
      ? await mtdDb
          .select()
          .from(user)
          .where(eq(user.id, loaded.conversation.userID))
          .limit(1)
      : [];

  const taskIds = new Set<string>();
  for (const row of loaded.rows) {
    for (const part of partsOf(row.parts)) {
      if (!isToolPart(part)) continue;
      collectTaskIds(part.input, taskIds);
      collectTaskIds(part.output, taskIds);
    }
  }

  const reply = findReply(loaded.rows, ref.messageId);
  return {
    ...summary,
    userEmail: owner[0]?.email ?? null,
    messages: loaded.rows.map((row) => ({
      id: row.id,
      clientMessageId: row.clientMessageID,
      role: row.role ?? "assistant",
      parts: partsOf(row.parts).map((part) =>
        part.type === "file" && typeof part.url === "string"
          ? { ...part, url: prefixApiUrl(part.url, item.production) }
          : part,
      ),
      createdAt: row.createdAt,
    })),
    dislikedMessageId: reply?.id ?? null,
    tasks: await fetchTasks([...taskIds], item.production),
  };
}
