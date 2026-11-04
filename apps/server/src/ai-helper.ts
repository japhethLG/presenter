// The AI helper's entry point (src/ai/helper.ts). Deployed, it is bundled as ai-helper.mjs.
import { homedir } from "node:os";
import { join } from "node:path";
import { startHelper } from "./ai/helper.ts";

const socket =
  process.env.PRESENTER_AI_SOCKET ?? join(homedir(), ".local/share/presenter-ai/ai.sock");
await startHelper(socket, process.env.CLAUDE_BIN ? { claude: process.env.CLAUDE_BIN } : {});
console.log(`presenter-ai on ${socket}`);
