// The server's modules, for the tests and the end-to-end tests that run it in-process.
export {
  addUser,
  makePassword,
  removeUser,
  renameUser,
  setPassword,
  setSongsAccount,
  songsAccount,
} from "./accounts.ts";
export { type Ai, type AiJob, socketAi } from "./ai/client.ts";
export { checkedPlan, SLIDES_SCHEMA, SLIDES_SYSTEM, slidesPrompt } from "./ai/slides.ts";
export { checkedTemplate, TEMPLATE_SCHEMA, TEMPLATE_SYSTEM } from "./ai/template.ts";
export { type Api, type ApiOptions, createApi } from "./api/index.ts";
export { STORES } from "@presenter/protocol";
export { type Data, openData } from "./data.ts";
export { cleanFiles, describeClean, FILE_GRACE_MS } from "./files.ts";
export { fetchPublic, isPrivateAddress } from "./links.ts";
export { createRemoteRelay } from "./remote-relay.ts";
