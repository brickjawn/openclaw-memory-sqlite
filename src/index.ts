// openclaw-memory-sqlite
// Local-first memory plugin: sqlite-vec + FTS5 + RRF fusion

import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";

export default definePluginEntry({
  id: "openclaw-memory-sqlite",
  name: "Memory SQLite",
  description: "sqlite-vec + FTS5 + normalized RRF fusion. No external services.",
  version: "2026.5.2",
  register(api) {
    api.logger.info("[memory-sqlite] plugin registered");
    // hooks and tools wired in subsequent tasks
  },
});
