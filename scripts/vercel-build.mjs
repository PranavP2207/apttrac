import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const databaseUrl = process.env.DATABASE_URL ?? "";
const isPostgres = /^postgres(ql)?:\/\//i.test(databaseUrl);
const isVercelBuild =
  process.env.VERCEL === "1" || process.env.FORCE_POSTGRES_SCHEMA === "1";

function runNode(scriptPath, args, env = process.env) {
  execFileSync(process.execPath, [scriptPath, ...args], {
    stdio: "inherit",
    env,
  });
}

if (isPostgres && isVercelBuild) {
  const schemaPath = "prisma/schema.prisma";
  const schema = readFileSync(schemaPath, "utf8");
  const updated = schema.replace(
    /provider\s*=\s*"sqlite"/,
    'provider = "postgresql"',
  );
  if (updated !== schema) {
    writeFileSync(schemaPath, updated);
    console.log("Switched Prisma provider to postgresql for Vercel build.");
  }

  runNode("node_modules/prisma/build/index.js", ["generate"]);
  runNode("node_modules/prisma/build/index.js", [
    "db",
    "push",
    "--skip-generate",
  ]);

  if (
    process.env.ALLOW_DEMO_SEED === "true" &&
    process.env.SEED_ADMIN_EMAIL &&
    process.env.SEED_ADMIN_PASSWORD
  ) {
    console.log("Running idempotent demo seed...");
    runNode("node_modules/tsx/dist/cli.mjs", ["prisma/seed.ts"]);
  }
} else {
  runNode("node_modules/prisma/build/index.js", ["generate"]);
}

runNode("node_modules/next/dist/bin/next", ["build"]);
