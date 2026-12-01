import { defineConfig } from "vitest/config";

// 画面テスト（ink）は描画のタイミングに左右されるので、テストファイルを並行で流さない（全体でも数秒）
export default defineConfig({
  test: { fileParallelism: false },
});
