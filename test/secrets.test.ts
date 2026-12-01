import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getSecret, loadOpRefs, takeFromEnv } from "../src/node/secrets.ts";

describe("秘密の読み方", () => {
  it("環境変数の鍵はメモリへ移し、環境変数からは消す（子プロセスに渡さない）", () => {
    process.env.LPL_TEST_KEY = "value-1";
    takeFromEnv(["LPL_TEST_KEY"]);
    expect(process.env.LPL_TEST_KEY).toBeUndefined();
    expect(getSecret("LPL_TEST_KEY")).toBe("value-1");
  });

  it(".env.op の参照を op read で読み、値は環境変数に入れない。頼んでいない名前は読まない", () => {
    const dir = mkdtempSync(join(tmpdir(), "lpl-op-"));
    const op = join(dir, "op");
    writeFileSync(op, `#!/bin/sh\n[ "$1" = read ] && [ "$3" = "op://V/I/credential" ] && printf 'value-2' && exit 0\nexit 1\n`);
    chmodSync(op, 0o755);
    const envFile = join(dir, ".env.op");
    writeFileSync(envFile, "LPL_TEST_KEY2=op://V/I/credential\nOTHER=op://V/X/credential\n# comment\n");
    const path = process.env.PATH;
    process.env.PATH = `${dir}:${path}`;
    try {
      expect(loadOpRefs(envFile, ["LPL_TEST_KEY2"])).toEqual([]);
    } finally {
      process.env.PATH = path;
    }
    expect(getSecret("LPL_TEST_KEY2")).toBe("value-2");
    expect(getSecret("OTHER")).toBeUndefined();
    expect(process.env.LPL_TEST_KEY2).toBeUndefined();
  });
});
