import { pgTable, varchar } from "drizzle-orm/pg-core";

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
