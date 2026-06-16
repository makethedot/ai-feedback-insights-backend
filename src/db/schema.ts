import { pgTable, varchar, text, boolean, jsonb } from "drizzle-orm/pg-core";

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
});

export const recolorTask = pgTable("recolor_tasks", {
  taskId: varchar("task_id").primaryKey(),
  inputUrl: varchar("input_url"),
  outputUrl: varchar("output_url"),
  colors: jsonb("colors").$type<string[]>(),
  labels: jsonb("labels").$type<string[]>(),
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
});
