import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

const g = globalThis as unknown as { __pg?: ReturnType<typeof postgres> };

export function db() {
  g.__pg ??= postgres(env().DATABASE_URL, { max: 5, idle_timeout: 30 });
  return drizzle(g.__pg, { schema });
}

export { schema };
