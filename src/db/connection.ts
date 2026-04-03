import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";
import * as mtdSchema from "./mtd-schema.js";

const client = postgres({
  host: process.env.DATABASE_HOST!,
  username: process.env.DATABASE_USER!,
  password: process.env.DATABASE_PASSWORD!,
  ssl: "require",
});
export const db = drizzle(client, { schema });

const qaClient = postgres({
  host: process.env.MTD_QA_DATABASE_HOST!,
  database: process.env.MTD_QA_DATABASE_NAME!,
  username: process.env.MTD_QA_DATABASE_USER!,
  password: process.env.MTD_QA_DATABASE_PASSWORD!,
  ssl: "require",
});

const prodClient = postgres({
  host: process.env.MTD_PROD_DATABASE_HOST!,
  database: process.env.MTD_PROD_DATABASE_NAME!,
  username: process.env.MTD_PROD_DATABASE_USER!,
  password: process.env.MTD_PROD_DATABASE_PASSWORD!,
  ssl: "require",
});

export const mtdQaDb = drizzle(qaClient, { schema: mtdSchema });
export const mtdProdDb = drizzle(prodClient, { schema: mtdSchema });

export function getMtdDb(production: boolean) {
  return production ? mtdProdDb : mtdQaDb;
}
