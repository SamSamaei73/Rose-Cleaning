import { readFile, writeFile, chmod } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
// Run `supabase status -o env` into this ignored, owner-readable file first.
const fields = Object.fromEntries(
  (await readFile(".local/supabase-status.env", "utf8"))
    .split("\n")
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
for (const field of ["API_URL", "DB_URL"])
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(
      new URL(fields[field]).hostname,
    )
  )
    throw new Error("Only isolated loopback services are allowed.");
const config = {
  APP_MODE: "connected",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  NEXT_PUBLIC_SUPABASE_URL: fields.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    fields.PUBLISHABLE_KEY || fields.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: fields.SERVICE_ROLE_KEY || fields.SECRET_KEY,
  APP_SECRET: randomBytes(32).toString("hex"),
  EMAIL_PROVIDER: "preview",
  EMAIL_SEND_ENABLED: "false",
  CONTACT_TO_EMAIL: "rose.cleaning.uk@icloud.com",
  ROSE_LOCAL_DEVELOPMENT: "true",
};
await writeFile(
  ".env.development.local",
  Object.entries(config)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n") + "\n",
  { mode: 0o600 },
);
await chmod(".env.development.local", 0o600);
const target = new URL(fields.DB_URL);
const env = {
  ...process.env,
  PGHOST: target.hostname,
  PGPORT: target.port,
  PGUSER: decodeURIComponent(target.username),
  PGPASSWORD: decodeURIComponent(target.password),
  PGDATABASE: target.pathname.slice(1),
};
const result = spawnSync(
  "psql",
  [
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    "set rose.local_demo='enabled'",
    "-f",
    "supabase/demo-seed.sql",
  ],
  { env, encoding: "utf8" },
);
if (result.status) throw new Error(result.stderr);
console.log(
  "Local connected configuration and fictional sample catalogue ready. Production configuration was not changed.",
);
