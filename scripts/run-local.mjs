import { loadEnvFile } from "node:process";
import { spawn } from "node:child_process";
loadEnvFile(".env.development.local");
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname,
  )
)
  throw new Error("This command requires isolated local Supabase.");
const command = process.argv[2];
if (!["build", "dev", "start"].includes(command))
  throw new Error("Choose build, dev or start.");
const child = spawn("npm", ["run", command, "--", ...process.argv.slice(3)], {
  env: process.env,
  stdio: "inherit",
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
