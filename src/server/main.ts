/** Web 用 API を手元で起動する：npm run serve（既定 127.0.0.1:8787。外部には公開しない） */
import { createFixedHintProvider, type TutorProvider } from "../core/tutor.ts";
import { verifyGeneratedLean } from "../node/generatedRunner.ts";
import { loadLessons } from "../node/lessons.ts";
import { commandExists, createClaudeProvider, createCodexProvider } from "../node/tutorProviders.ts";
import { createApiServer } from "./http.ts";

const { lessons, errors } = loadLessons();
for (const e of errors) console.error(e);
const get = (id: string) => lessons.find((l) => l.content.id === id);
const providers: TutorProvider[] = [];
if (commandExists("claude")) providers.push(createClaudeProvider(get));
if (commandExists("codex")) providers.push(createCodexProvider(get));
providers.push(createFixedHintProvider(get));

const server = createApiServer({
  lessons,
  providers,
  verify: process.env.LPL_ENABLE_VERIFY === "1" ? (gen) => verifyGeneratedLean(gen, { title: "例", question: "" }) : undefined,
});
const port = Number(process.env.PORT ?? 8787);
server.listen(port, "127.0.0.1", () => console.log(`lean-proof-lens API: http://127.0.0.1:${port}/api/health`));
