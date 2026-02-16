/**
 * Qdrant Service
 * Handles vector database operations for code search
 */

import OpenAI from "openai";
import { config } from "../config/index.js";

let embeddingClient = null;

/**
 * Initialize OpenAI client for embeddings
 */
export function initEmbeddingClient() {
  if (config.codeContext.enabled && config.llm.openai.apiKey) {
    embeddingClient = new OpenAI({ apiKey: config.llm.openai.apiKey });
    return embeddingClient;
  }
  return null;
}

/**
 * Get embedding client
 */
function getEmbeddingClient() {
  if (!embeddingClient) {
    embeddingClient = initEmbeddingClient();
  }
  return embeddingClient;
}

/**
 * Fetch from Qdrant API
 */
async function qdrantFetch(url, opts) {
  const response = await fetch(url, opts);
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`QDRANT ${response.status} ${response.statusText}: ${text}`);
  }
  return response.json().catch(() => ({}));
}

/**
 * Generate embedding for query text
 */
export async function embedQuery(text) {
  const client = getEmbeddingClient();
  if (!client) {
    throw new Error(
      "OpenAI embeddings client not initialized (ENABLE_CODE_CONTEXT=true requires OPENAI_API_KEY)"
    );
  }

  const response = await client.embeddings.create({
    model: config.codeContext.embedModel,
    input: text,
  });

  return response.data?.[0]?.embedding;
}

/**
 * Build Qdrant filter
 */
function buildQdrantFilter({ repo, pathPrefix, ext, lang }) {
  const must = [];
  if (repo) must.push({ key: "repo", match: { value: repo } });
  if (pathPrefix) must.push({ key: "path", match: { text: pathPrefix } });
  if (ext) must.push({ key: "ext", match: { value: ext } });
  if (lang) must.push({ key: "lang", match: { value: lang } });
  if (!must.length) return null;
  return { must };
}

/**
 * Truncate code snippet
 */
function safeSnippet(code, max = 900) {
  const s = (code ?? "").toString();
  if (s.length <= max) return s;
  return s.slice(0, max) + "\n... (truncated)";
}

/**
 * Search code in Qdrant
 */
export async function searchCode({
  query,
  repo = null,
  limit = 5,
  pathPrefix = null,
  ext = null,
  lang = null,
  minScore = 0.0,
}) {
  const { qdrantUrl, collectionPrefix, repos } = config.codeContext;

  if (!config.codeContext.enabled) {
    throw new Error("Code context is not enabled");
  }

  const effectiveRepo = repo || repos[0];
  if (!effectiveRepo) {
    throw new Error("repo is required (or set REPOS env)");
  }

  const collection = `${collectionPrefix}${effectiveRepo}`;
  const vector = await embedQuery(query);

  const filter = buildQdrantFilter({
    repo: effectiveRepo,
    pathPrefix,
    ext,
    lang,
  });

  const body = {
    vector,
    limit: Math.min(Number(limit) || 5, 20),
    with_payload: true,
    with_vector: false,
  };
  if (filter) body.filter = filter;

  const data = await qdrantFetch(`${qdrantUrl}/collections/${collection}/points/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const results = (data?.result || [])
    .map((r) => {
      const p = r.payload || {};
      return {
        score: r.score,
        repo: p.repo,
        path: p.path,
        start_line: p.start_line,
        end_line: p.end_line,
        lang: p.lang,
        ext: p.ext,
        section: p.section ?? null,
        snippet: safeSnippet(p.code, 900),
      };
    })
    .filter((r) => r.score >= Number(minScore || 0));

  return { collection, results };
}

/**
 * Fetch code context for AI prompts
 */
export async function fetchCodeContext({
  query,
  repo = null,
  limit = 6,
  pathPrefix = "iceberg/V2",
  minScore = 0.25,
}) {
  const { repos } = config.codeContext;
  const effectiveRepo = repo || repos[0];

  if (!effectiveRepo) {
    throw new Error("REPOS env is empty; set REPOS=lifesycle-api");
  }

  const { results } = await searchCode({
    query,
    repo: effectiveRepo,
    limit,
    pathPrefix,
    minScore,
  });

  const avgScore = results.length
    ? results.reduce((a, b) => a + (b.score ?? 0), 0) / results.length
    : 0;

  const blocks = results
    .map((r) => ({
      score: r.score ?? 0,
      repo: r.repo ?? effectiveRepo,
      path: r.path ?? "Bilgi eksik",
      startLine: r.start_line ?? null,
      endLine: r.end_line ?? null,
      text: r.snippet,
    }))
    .filter((x) => x.path && x.startLine != null && x.endLine != null && x.text)
    .slice(0, limit);

  return { blocks, avgScore };
}
