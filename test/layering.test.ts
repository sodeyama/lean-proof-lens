import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../src/node/paths.ts";

describe("層の分離（Web 版で core を共用するため）", () => {
  it("src/core は Node の API・ink・react・src/node に依存しない", () => {
    const dir = join(ROOT, "src/core");
    for (const f of readdirSync(dir)) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src, f).not.toMatch(/from "node:|from "(fs|path|child_process|os)"|from "ink|from "react|\.\.\/node\//);
    }
  });
});
