import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";
import * as mtdSchema from "./mtd-schema.js";

const client = postgres({
  host: process.env.DATABASE_HOST!,
  // Optional: without it the database is named after the user.
  ...(process.env.DATABASE_NAME && { database: process.env.DATABASE_NAME }),
  username: process.env.DATABASE_USER!,
  password: process.env.DATABASE_PASSWORD!,
  ssl: "require",
});
export const db = drizzle(client, { schema });

// The main MTD database for one environment. Either may be left unset (e.g.
// running locally without prod access): its feedback then lists without
// related data instead of failing the whole page.
function mtdDatabase(prefix: "MTD_QA" | "MTD_PROD") {
  const host = process.env[`${prefix}_DATABASE_HOST`];
  if (!host) {
    console.warn(
      `${prefix}_DATABASE_* not set: that environment's related data is skipped.`,
    );
    return null;
  }
  return drizzle(
    postgres({
      host,
      database: process.env[`${prefix}_DATABASE_NAME`]!,
      username: process.env[`${prefix}_DATABASE_USER`]!,
      password: process.env[`${prefix}_DATABASE_PASSWORD`]!,
      ssl: "require",
    }),
    { schema: mtdSchema },
  );
}

const mtdQaDb = mtdDatabase("MTD_QA");
const mtdProdDb = mtdDatabase("MTD_PROD");

export type MtdDb = NonNullable<typeof mtdQaDb>;

export function getMtdDb(production: boolean): MtdDb | null {
  return production ? mtdProdDb : mtdQaDb;
}
