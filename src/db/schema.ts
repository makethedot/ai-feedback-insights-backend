import {
  pgTable,
  varchar,
  text,
  boolean,
  jsonb,
  integer,
} from "drizzle-orm/pg-core";

export const feedback = pgTable("feedback", {
  id: varchar("id").primaryKey(),
  production: boolean("production").notNull().default(false),
  type: varchar("type").notNull(),
  category: varchar("category"),
  description: text("description"),
  versionId: varchar("version_id"),
  tryonId: varchar("tryon_id"),
  taskId: varchar("task_id"),
  createdAt: varchar("created_at"),
  url: varchar("url"),
  email: varchar("email"),
  isPositive: boolean("is_positive").notNull().default(false),
  // Agent chat (MTD-1960): the conversation, the reply (its client id) and
  // the Langfuse traces the reply ran in.
  conversationId: varchar("conversation_id"),
  messageId: varchar("message_id"),
  langfuseTraceIds: jsonb("langfuse_trace_ids").$type<string[]>(),
});

export type Feedback = typeof feedback.$inferSelect;

export const sketchGenerationTask = pgTable("sketch_generation_tasks", {
  taskId: varchar("task_id").primaryKey(),
  baseImageUrl: varchar("base_image_url"),
  sketch: varchar("sketch"),
  gender: varchar("gender"),
  category: varchar("category"),
  subcategory: varchar("subcategory"),
  prompt: text("prompt"),
  status: varchar("status"),
  error: text("error"),
});

export const recolorTask = pgTable("recolor_tasks", {
  taskId: varchar("task_id").primaryKey(),
  inputUrl: varchar("input_url"),
  outputUrl: varchar("output_url"),
  colors: jsonb("colors").$type<string[]>(),
  labels: jsonb("labels").$type<string[]>(),
  status: varchar("status"),
  errorMessage: text("error_message"),
});

export const quickEditTask = pgTable("quick_edit_tasks", {
  taskId: varchar("task_id").primaryKey(),
  inputImageUrl: varchar("input_image_url"),
  outputImageUrl: varchar("output_image_url"),
  prompt: text("prompt"),
  model: varchar("model"),
  status: varchar("status"),
  referenceImageUrls: jsonb("reference_image_urls").$type<string[]>(),
  sourceVersionId: varchar("source_version_id"),
  errorMessage: text("error_message"),
});

// The task tables below are read for agent chat: a tool that runs in the
// background answers with a taskId, and the image it made is on that task's
// row. Only the columns the transcript shows are listed.

export const imageGenerationTask = pgTable("image_generation_tasks", {
  taskId: varchar("task_id").primaryKey(),
  sketchS3Path: varchar("sketch_s3_path"),
  prompt: text("prompt"),
  outputUrl: varchar("output_url"),
  model: varchar("model"),
  status: varchar("status"),
  errorMessage: text("error_message"),
});

export const upscaleTask = pgTable("upscale_tasks", {
  taskId: varchar("task_id").primaryKey(),
  inputUrl: varchar("input_url"),
  outputUrl: varchar("output_url"),
  status: varchar("status"),
  errorMessage: text("error_message"),
});

export const removeBackgroundTask = pgTable("remove_background_tasks", {
  taskId: varchar("task_id").primaryKey(),
  inputUrl: varchar("input_url"),
  outputUrl: varchar("output_url"),
  status: varchar("status"),
  errorMessage: text("error_message"),
});

export const studioTask = pgTable("studio_tasks", {
  taskId: varchar("task_id").primaryKey(),
  inputImage: varchar("input_image"),
  tryOnImage: varchar("try_on_image"),
  taskType: varchar("task_type"),
  view: varchar("view"),
  status: varchar("status"),
  errorMessage: text("error_message"),
});

export const knitPatternTask = pgTable("knit_pattern_tasks", {
  taskId: varchar("task_id").primaryKey(),
  garmentUrl: varchar("garment_url"),
  outputUrl: varchar("output_url"),
  prompt: text("prompt"),
  status: varchar("status"),
  errorMessage: text("error_message"),
});

// Render 2.0 jobs (/apply-part-prints, /trim-edit). Written by basten.
export const partPrintTask = pgTable("part_print_tasks", {
  taskId: varchar("task_id").primaryKey(),
  endpoint: varchar("endpoint"),
  skill: varchar("skill"),
  garmentUrl: varchar("garment_url"),
  outputUrl: varchar("output_url"),
  status: varchar("status"),
  error: text("error"),
  parentTaskId: varchar("parent_task_id"),
  retryCount: integer("retry_count"),
});
