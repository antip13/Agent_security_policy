import * as dotenv from "dotenv";
dotenv.config();

import { runOrchestrator } from "./orchestrator";

runOrchestrator().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Fatal error:", error);
  process.exitCode = 1;
});
