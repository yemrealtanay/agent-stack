/**
 * Configuration module
 * Centralized environment variable management
 */

export const config = {
  // Server
  port: Number(process.env.PORT || 8787),
  dryRun: String(process.env.DRY_RUN || "true").toLowerCase() === "true",

  // LLM Provider
  llm: {
    provider: (process.env.LLM_PROVIDER || "openai").toLowerCase(),

    // Ollama
    ollama: {
      baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
      model: process.env.OLLAMA_MODEL || "gemma2:9b-instruct-q4_K_M",
    },

    // OpenAI
    openai: {
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL || "gpt-5-mini",
    },
  },

  // Code Context (Qdrant)
  codeContext: {
    enabled: String(process.env.ENABLE_CODE_CONTEXT || "false").toLowerCase() === "true",
    qdrantUrl: process.env.QDRANT_URL || "http://localhost:6333",
    collectionPrefix: process.env.CODE_COLLECTION_PREFIX || "code_v2_",
    embedModel: process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small",
    repos: (process.env.REPOS || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  },
};

/**
 * Validate required configuration
 */
export function validateConfig() {
  const { llm, codeContext } = config;

  if (llm.provider === "openai" && !llm.openai.apiKey) {
    throw new Error("OPENAI_API_KEY is missing");
  }

  if (codeContext.enabled && !llm.openai.apiKey) {
    throw new Error("OPENAI_API_KEY is missing (needed for code embeddings)");
  }
}
