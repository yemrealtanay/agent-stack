/**
 * Jira Service
 * Jira REST API v3 — read + write operations
 */

import { config } from "../config/index.js";

function getAuthHeader() {
  const { email, token } = config.jira;
  if (!email || !token) throw new Error("JIRA_EMAIL and JIRA_TOKEN are required");
  return "Basic " + Buffer.from(`${email}:${token}`).toString("base64");
}

function jiraUrl(path) {
  const { host } = config.jira;
  if (!host) throw new Error("JIRA_HOST is required");
  return `https://${host}/rest/api/3${path}`;
}

async function jiraFetch(path, opts = {}) {
  const res = await fetch(jiraUrl(path), {
    ...opts,
    headers: {
      Authorization: getAuthHeader(),
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(opts.headers || {}),
    },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Jira ${res.status} ${res.statusText}: ${text}`);
  }

  if (res.status === 204) return null;
  return res.json();
}

/**
 * Search issues by JQL
 */
export async function getIssues(jql, { maxResults = 50, fields } = {}) {
  const defaultFields = [
    "key", "summary", "description", "status", "priority",
    "assignee", "reporter", "labels", "issuetype", "created", "updated",
  ];

  const data = await jiraFetch("/search/jql", {
    method: "POST",
    body: JSON.stringify({
      jql,
      maxResults,
      fields: fields || defaultFields,
    }),
  });

  return (data?.issues || []).map(normalizeIssue);
}

/**
 * Get single issue by key
 */
export async function getIssue(key) {
  const data = await jiraFetch(`/issue/${key}`);
  return normalizeIssue(data);
}

/**
 * Create a new issue
 */
export async function createIssue({ projectKey, summary, description, issuetype = "Task", priority, labels = [] }) {
  if (config.dryRun) {
    return { dryRun: true, key: "DRY-0", summary, description };
  }

  const body = {
    fields: {
      project: { key: projectKey },
      summary,
      issuetype: { name: issuetype },
      ...(priority ? { priority: { name: priority } } : {}),
      ...(labels.length ? { labels } : {}),
      ...(description ? {
        description: {
          type: "doc",
          version: 1,
          content: [{ type: "paragraph", content: [{ type: "text", text: description }] }],
        }
      } : {}),
    },
  };

  return jiraFetch("/issue", { method: "POST", body: JSON.stringify(body) });
}

/**
 * Add a comment to an issue
 */
export async function createComment(issueKey, body) {
  if (config.dryRun) {
    return { dryRun: true, issueKey, body };
  }

  return jiraFetch(`/issue/${issueKey}/comment`, {
    method: "POST",
    body: JSON.stringify({
      body: {
        type: "doc",
        version: 1,
        content: [{ type: "paragraph", content: [{ type: "text", text: body }] }],
      },
    }),
  });
}

/**
 * Update issue fields (status transition, assignee, etc.)
 */
export async function updateIssue(issueKey, fields) {
  if (config.dryRun) {
    return { dryRun: true, issueKey, fields };
  }

  return jiraFetch(`/issue/${issueKey}`, {
    method: "PUT",
    body: JSON.stringify({ fields }),
  });
}

/**
 * Transition issue to a new status
 */
export async function transitionIssue(issueKey, transitionName) {
  if (config.dryRun) {
    return { dryRun: true, issueKey, transitionName };
  }

  const transitions = await jiraFetch(`/issue/${issueKey}/transitions`);
  const target = (transitions?.transitions || []).find(
    (t) => t.name.toLowerCase() === transitionName.toLowerCase()
  );

  if (!target) {
    const names = (transitions?.transitions || []).map((t) => t.name).join(", ");
    throw new Error(`Transition '${transitionName}' not found. Available: ${names}`);
  }

  return jiraFetch(`/issue/${issueKey}/transitions`, {
    method: "POST",
    body: JSON.stringify({ transition: { id: target.id } }),
  });
}

function normalizeIssue(issue) {
  const f = issue.fields || {};
  return {
    key: issue.key,
    summary: f.summary || "",
    description: extractDescription(f.description),
    status: f.status?.name || "",
    priority: f.priority?.name || "",
    assignee: f.assignee?.displayName || null,
    reporter: f.reporter?.displayName || null,
    issueType: f.issuetype?.name || "",
    labels: f.labels || [],
    created: f.created || null,
    updated: f.updated || null,
  };
}

function extractDescription(desc) {
  if (!desc) return "";
  if (typeof desc === "string") return desc;
  // Atlassian Document Format — extract plain text
  const lines = [];
  function walk(node) {
    if (!node) return;
    if (node.type === "text") lines.push(node.text || "");
    if (Array.isArray(node.content)) node.content.forEach(walk);
  }
  walk(desc);
  return lines.join(" ").trim();
}
