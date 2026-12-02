import {
  pgTable,
  varchar,
  jsonb,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";

// Agent chat (MTD-1960).
export const agentConversation = pgTable("AgentConversation", {
  id: varchar("id").primaryKey(),
  title: varchar("title"),
  userID: varchar("userID"),
  boardID: varchar("boardID"),
  deleted: boolean("deleted"),
  createdAt: timestamp("createdAt", { mode: "string" }),
});

export const agentMessage = pgTable("AgentMessage", {
  id: varchar("id").primaryKey(),
  conversationID: varchar("conversationID"),
  role: varchar("role"),
  parts: jsonb("parts"),
  metadata: jsonb("metadata"),
  clientMessageID: varchar("clientMessageID"),
  createdAt: timestamp("createdAt", { mode: "string" }),
});

export const user = pgTable("User", {
  id: varchar("id").primaryKey(),
  email: varchar("email"),
});

export const board = pgTable("Board", {
  id: varchar("id").primaryKey(),
  name: varchar("name"),
});

export const version = pgTable("Version", {
  id: varchar("id").primaryKey(),
  url: varchar("url"),
  renderPath: varchar("renderPath"),
  styleID: varchar("styleID"),
});

export const style = pgTable("Style", {
  id: varchar("id").primaryKey(),
  name: varchar("name"),
  description: varchar("description"),
  category: varchar("category"),
  subcategory: varchar("subcategory"),
  displayUrl: varchar("displayUrl"),
  gender: varchar("gender"),
  sketch: varchar("sketch"),
  material: varchar("material"),
  color: varchar("color"),
  pantoneTCXCode: varchar("pantoneTCXCode"),
});

export const tryOnImage = pgTable("TryOnImage", {
  id: varchar("id").primaryKey(),
  tryOnImage: varchar("tryOnImage"),
  versionID: varchar("versionID"),
  modelID: varchar("modelID"),
  poseID: varchar("poseID"),
});

export const fashionModel = pgTable("FashionModel", {
  id: varchar("id").primaryKey(),
  name: varchar("name"),
  forwardImage: varchar("forwardImage"),
});

export const pose = pgTable("Pose", {
  id: varchar("id").primaryKey(),
  name: varchar("name"),
  poseImage: varchar("poseImage"),
});
