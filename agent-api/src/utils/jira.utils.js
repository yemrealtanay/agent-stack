/**
 * Jira Utilities
 * Helper functions for normalizing and processing Jira data
 */

/**
 * Normalize issues payload from various input formats
 */
export function normalizeIssuesPayload(rawInput) {
  let input = rawInput;

  // Parse string input as JSON if possible
  if (typeof input === "string") {
    try {
      input = JSON.parse(input);
    } catch {
      // Keep as string if parsing fails
    }
  }

  // Try to extract issues from various nested structures
  const issues =
    input?.issues ??
    input?.input?.issues ??
    input?.data?.issues ??
    (Array.isArray(input) && input[0]?.issues) ??
    null;

  // Extract metadata
  const meta =
    input?.meta ??
    input?.input?.meta ??
    {
      kind: input?.kind,
      source: input?.source,
      generated_at: input?.generated_at,
    };

  // Validate issues array
  if (!Array.isArray(issues) || issues.length === 0) {
    return { issues: null, meta, reason: "issues_missing_or_empty" };
  }

  // Clean and normalize each issue
  const cleaned = issues.map((it) => ({
    key: it.key,
    summary: it.summary,
    issueType: it.issueType,
    priority: it.priority,
    status: it.status,
    reporter: it.reporter,
    updated: it.updated,
    dueDate: it.dueDate,
    labels: it.labels,
    description: (it.description ?? "").toString().slice(0, 2000),
    lastComment: (it.lastComment ?? "").toString().slice(0, 800),
  }));

  return { issues: cleaned, meta, reason: null };
}

/**
 * Build debug info for failed normalization
 */
export function buildDebugInfo(body) {
  return {
    bodyType: typeof body,
    bodyKeys: body && typeof body === "object" ? Object.keys(body) : null,
    inputType: typeof body?.input,
    inputKeys: body?.input && typeof body.input === "object" ? Object.keys(body.input) : null,
    inputPreview: body?.input ? JSON.stringify(body.input).slice(0, 500) : null,
  };
}
