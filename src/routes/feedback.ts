import { Router } from "express";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { eq, inArray, count } from "drizzle-orm";
import { db, getMtdDb } from "../db/connection.js";
import {
  feedback,
  sketchGenerationTask,
  recolorTask,
  quickEditTask,
} from "../db/schema.js";
import * as mtdSchema from "../db/mtd-schema.js";
import {
  fetchAgentChatSummaries,
  fetchAgentChatTranscript,
  type AgentChatSummary,
} from "./agent-chat.js";
import {
  version,
  style,
  tryOnImage,
  fashionModel,
  pose,
} from "../db/mtd-schema.js";

type MtdDb = PostgresJsDatabase<typeof mtdSchema>;

type StyleInfo = {
  name: string | null;
  description: string | null;
  category: string | null;
  subcategory: string | null;
  displayUrl: string | null;
  gender: string | null;
  sketch: string | null;
  material: string | null;
  color: string | null;
  pantoneTCXCode: string | null;
};

type RenderRelated = {
  versionUrl: string | null;
  sketch: string | null;
  renderPath: string | null;
  style: StyleInfo | null;
};

type TryOnRelated = {
  tryOnImageUrl: string | null;
  versionUrl: string | null;
  modelName: string | null;
  forwardImage: string | null;
  poseName: string | null;
  poseImage: string | null;
};

type SketchRelated = {
  baseImageUrl: string | null;
  sketch: string | null;
  gender: string | null;
  category: string | null;
  subcategory: string | null;
  prompt: string | null;
};

type RecoloredRelated = {
  inputUrl: string | null;
  outputUrl: string | null;
  colors: string[] | null;
  labels: string[] | null;
};

type QuickEditRelated = {
  inputUrl: string | null;
  outputUrl: string | null;
  prompt: string | null;
  model: string | null;
  referenceUrls: string[] | null;
};

type RelatedImages = Record<
  string,
  | RenderRelated
  | TryOnRelated
  | SketchRelated
  | RecoloredRelated
  | QuickEditRelated
  | AgentChatSummary
>;

function prefixApiUrl(raw: unknown, production: boolean): string | null {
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

async function fetchSketchRelated(
  items: { id: string; production: boolean; taskId: string | null }[],
): Promise<Record<string, SketchRelated>> {
  const taskIds = [
    ...new Set(items.map((i) => i.taskId).filter(Boolean)),
  ] as string[];
  if (taskIds.length === 0) return {};

  const tasks = await db
    .select()
    .from(sketchGenerationTask)
    .where(inArray(sketchGenerationTask.taskId, taskIds));

  const taskMap = new Map(tasks.map((t) => [t.taskId, t]));

  const result: Record<string, SketchRelated> = {};
  for (const item of items) {
    if (!item.taskId) continue;
    const t = taskMap.get(item.taskId);
    if (!t) continue;
    result[item.id] = {
      baseImageUrl: prefixApiUrl(t.baseImageUrl, item.production),
      sketch: t.sketch,
      gender: t.gender,
      category: t.category,
      subcategory: t.subcategory,
      prompt: t.prompt,
    };
  }
  return result;
}

async function fetchRecoloredRelated(
  items: { id: string; production: boolean; taskId: string | null }[],
): Promise<Record<string, RecoloredRelated>> {
  const taskIds = [
    ...new Set(items.map((i) => i.taskId).filter(Boolean)),
  ] as string[];
  if (taskIds.length === 0) return {};

  const tasks = await db
    .select()
    .from(recolorTask)
    .where(inArray(recolorTask.taskId, taskIds));

  const taskMap = new Map(tasks.map((t) => [t.taskId, t]));

  const result: Record<string, RecoloredRelated> = {};
  for (const item of items) {
    if (!item.taskId) continue;
    const t = taskMap.get(item.taskId);
    if (!t) continue;
    result[item.id] = {
      inputUrl: prefixApiUrl(t.inputUrl, item.production),
      outputUrl: t.outputUrl ?? null,
      colors: t.colors ?? null,
      labels: t.labels ?? null,
    };
  }
  return result;
}

async function fetchQuickEditRelated(
  items: { id: string; production: boolean; taskId: string | null }[],
): Promise<Record<string, QuickEditRelated>> {
  const taskIds = [
    ...new Set(items.map((i) => i.taskId).filter(Boolean)),
  ] as string[];
  if (taskIds.length === 0) return {};

  const tasks = await db
    .select()
    .from(quickEditTask)
    .where(inArray(quickEditTask.taskId, taskIds));

  const taskMap = new Map(tasks.map((t) => [t.taskId, t]));

  const result: Record<string, QuickEditRelated> = {};
  for (const item of items) {
    if (!item.taskId) continue;
    const t = taskMap.get(item.taskId);
    if (!t) continue;
    result[item.id] = {
      inputUrl: prefixApiUrl(t.inputImageUrl, item.production),
      outputUrl: prefixApiUrl(t.outputImageUrl, item.production),
      prompt: t.prompt,
      model: t.model,
      referenceUrls: t.referenceImageUrls
        ? t.referenceImageUrls.map((u) => prefixApiUrl(u, item.production) ?? u)
        : null,
    };
  }
  return result;
}

async function fetchRenderRelated(
  mtdDb: MtdDb,
  items: { id: string; versionId: string | null }[],
): Promise<Record<string, RenderRelated>> {
  const versionIds = [
    ...new Set(items.map((i) => i.versionId).filter(Boolean)),
  ] as string[];
  if (versionIds.length === 0) return {};

  const versions = await mtdDb
    .select()
    .from(version)
    .where(inArray(version.id, versionIds));

  const styleIds = [
    ...new Set(versions.map((v) => v.styleID).filter(Boolean)),
  ] as string[];
  const styles =
    styleIds.length > 0
      ? await mtdDb.select().from(style).where(inArray(style.id, styleIds))
      : [];

  const versionMap = new Map(versions.map((v) => [v.id, v]));
  const styleMap = new Map(styles.map((s) => [s.id, s]));

  const result: Record<string, RenderRelated> = {};
  for (const item of items) {
    if (!item.versionId) continue;
    const v = versionMap.get(item.versionId);
    if (!v) continue;
    const s = v.styleID ? styleMap.get(v.styleID) : null;
    result[item.id] = {
      versionUrl: v.url,
      sketch: s?.sketch ?? null,
      renderPath: v.renderPath,
      style: s
        ? {
            name: s.name,
            description: s.description,
            category: s.category,
            subcategory: s.subcategory,
            displayUrl: s.displayUrl,
            gender: s.gender,
            sketch: s.sketch,
            material: s.material,
            color: s.color,
            pantoneTCXCode: s.pantoneTCXCode,
          }
        : null,
    };
  }
  return result;
}

async function fetchTryOnRelated(
  mtdDb: MtdDb,
  items: { id: string; tryonId: string | null }[],
): Promise<Record<string, TryOnRelated>> {
  const tryonIds = [
    ...new Set(items.map((i) => i.tryonId).filter(Boolean)),
  ] as string[];
  if (tryonIds.length === 0) return {};

  const tryOnImages = await mtdDb
    .select()
    .from(tryOnImage)
    .where(inArray(tryOnImage.id, tryonIds));

  const versionIds = [
    ...new Set(tryOnImages.map((t) => t.versionID).filter(Boolean)),
  ] as string[];
  const modelIds = [
    ...new Set(tryOnImages.map((t) => t.modelID).filter(Boolean)),
  ] as string[];
  const poseIds = [
    ...new Set(tryOnImages.map((t) => t.poseID).filter(Boolean)),
  ] as string[];

  const [versions, models, poses] = await Promise.all([
    versionIds.length > 0
      ? mtdDb.select().from(version).where(inArray(version.id, versionIds))
      : [],
    modelIds.length > 0
      ? mtdDb
          .select()
          .from(fashionModel)
          .where(inArray(fashionModel.id, modelIds))
      : [],
    poseIds.length > 0
      ? mtdDb.select().from(pose).where(inArray(pose.id, poseIds))
      : [],
  ]);

  const versionMap = new Map(versions.map((v) => [v.id, v]));
  const modelMap = new Map(models.map((m) => [m.id, m]));
  const poseMap = new Map(poses.map((p) => [p.id, p]));

  const result: Record<string, TryOnRelated> = {};
  for (const item of items) {
    if (!item.tryonId) continue;
    const t = tryOnImages.find((ti) => ti.id === item.tryonId);
    if (!t) continue;
    const v = t.versionID ? versionMap.get(t.versionID) : null;
    const m = t.modelID ? modelMap.get(t.modelID) : null;
    const p = t.poseID ? poseMap.get(t.poseID) : null;
    result[item.id] = {
      tryOnImageUrl: t.tryOnImage,
      versionUrl: v?.url ?? null,
      modelName: m?.name ?? null,
      forwardImage: m?.forwardImage ?? null,
      poseName: p?.name ?? null,
      poseImage: p?.poseImage ?? null,
    };
  }
  return result;
}

async function fetchRelatedForItems(
  feedbackType: string,
  items: (typeof feedback.$inferSelect)[],
): Promise<RelatedImages> {
  if (feedbackType === "agent-chat") {
    return fetchAgentChatSummaries(items);
  }

  if (feedbackType === "sketch") {
    return fetchSketchRelated(items);
  }

  if (feedbackType === "recolored") {
    return fetchRecoloredRelated(items);
  }

  if (feedbackType === "quickedit") {
    return fetchQuickEditRelated(items);
  }

  const prodItems = items.filter((i) => i.production);
  const qaItems = items.filter((i) => !i.production);

  const fetchFn =
    feedbackType === "render"
      ? fetchRenderRelated
      : feedbackType === "tryonimage"
        ? fetchTryOnRelated
        : null;

  if (!fetchFn) return {};

  // An environment whose database isn't configured lists without related data.
  const prodDb = getMtdDb(true);
  const qaDb = getMtdDb(false);
  const [prodRelated, qaRelated] = await Promise.all([
    prodDb && prodItems.length > 0 ? fetchFn(prodDb, prodItems) : {},
    qaDb && qaItems.length > 0 ? fetchFn(qaDb, qaItems) : {},
  ]);

  return { ...prodRelated, ...qaRelated };
}

export const feedbackRouter = Router();

feedbackRouter.get("/", async (req, res) => {
  try {
    const feedbackType =
      typeof req.query.type === "string" ? req.query.type : "render";

    const typeFilter =
      feedbackType === "render"
        ? inArray(feedback.type, ["render", "stylebuilder"])
        : eq(feedback.type, feedbackType);

    const items = await db
      .select()
      .from(feedback)
      .where(typeFilter)
      .orderBy(feedback.createdAt);

    const categoryCounts = await db
      .select({
        category: feedback.category,
        count: count(),
      })
      .from(feedback)
      .where(typeFilter)
      .groupBy(feedback.category);

    const dailyMap = new Map<string, number>();
    for (const item of items) {
      if (item.createdAt) {
        const parsed = new Date(item.createdAt);
        if (!isNaN(parsed.getTime())) {
          const date = parsed.toISOString().split("T")[0];
          dailyMap.set(date, (dailyMap.get(date) ?? 0) + 1);
        }
      }
    }
    const dailyCounts = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));

    const relatedImages = await fetchRelatedForItems(feedbackType, items);

    res.json({
      items,
      categoryCounts: categoryCounts.map((c) => ({
        category: c.category,
        count: Number(c.count),
      })),
      dailyCounts,
      totalCount: items.length,
      selectedType: feedbackType,
      relatedImages,
      hostedUrl: process.env.HOSTED_URL ?? "",
      // QA and prod trace to separate Langfuse projects.
      langfuseProjectUrls: {
        qa: process.env.LANGFUSE_QA_PROJECT_URL ?? "",
        prod: process.env.LANGFUSE_PROD_PROJECT_URL ?? "",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Feedback query error:", err);
    res.status(500).json({ error: message });
  }
});

// One agent-chat feedback row's conversation, with the reply it is about and
// the images every background tool made (MTD-1960).
feedbackRouter.get("/:id/agent-chat", async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(feedback)
      .where(eq(feedback.id, req.params.id))
      .limit(1);
    const item = rows[0];
    if (!item || item.type !== "agent-chat") {
      res.status(404).json({ error: "Agent chat feedback not found" });
      return;
    }
    res.json(await fetchAgentChatTranscript(item));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Agent chat transcript error:", err);
    res.status(500).json({ error: message });
  }
});
