import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: env("DIRECT_URL") ?? env("DATABASE_URL") ?? "postgresql://localhost:5432/kridha",
  },
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
