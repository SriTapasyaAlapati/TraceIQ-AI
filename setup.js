import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
writeFileSync(
  ".env",
  readFileSync(".env.example", "utf8").replace(
    /^(JWT_SECRET|INTERNAL)=/gm,
    (m) => m + randomBytes(32).toString("hex"),
  ),
  { flag: "wx" },
);
