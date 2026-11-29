import { readFile, unlink } from "node:fs/promises";
if (!process.stdout.isTTY)
  throw new Error(
    "Open this handoff in your own interactive terminal, not a log or redirected output.",
  );
const path = process.argv[2] || ".local/staff-credentials-once.json";
const contents = await readFile(path, "utf8");
console.log(contents);
await unlink(path);
console.log(
  "The one-time handoff file has been removed. Store these credentials securely and change each temporary password at first login.",
);
