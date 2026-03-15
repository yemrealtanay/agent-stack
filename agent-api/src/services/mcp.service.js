/**
 * MCP Service
 * Model Context Protocol server — exposes agent-stack tools to Claude Desktop
 *
 * Connect: claude mcp add agent-stack --transport sse http://localhost:8787/mcp
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { config } from "../config/index.js";

export function createMcpServer() {
  const server = new McpServer({
    name: "agent-stack",
    version: "1.0.0",
  });

  // ── Code Search ─────────────────────────────────────────────────────────────

  server.tool(
    "search_code",
    "Search the codebase using semantic similarity. Returns relevant code snippets with file paths and line numbers.",
    {
      query: z.string().describe("Natural language search query"),
      repo: z.string().optional().describe("Repository name (defaults to first in REPOS env)"),
      limit: z.number().int().min(1).max(20).optional().default(6).describe("Max results"),
    },
    async ({ query, repo, limit }) => {
      const { searchCode } = await import("./qdrant.service.js");
      const { results } = await searchCode({
        query,
        repo: repo || config.codeContext.repos[0] || null,
        limit,
        pathPrefix: config.codeContext.pathPrefix,
        minScore: 0.25,
      });

      if (!results.length) return { content: [{ type: "text", text: "No matching code found." }] };

      const text = results.map((r, i) =>
        `## ${i + 1}. ${r.repo}:${r.path} (lines ${r.start_line}-${r.end_line}, score: ${r.score.toFixed(3)})\n\`\`\`\n${r.snippet}\n\`\`\``
      ).join("\n\n");

      return { content: [{ type: "text", text }] };
    }
  );

  // ── Ask Agent ────────────────────────────────────────────────────────────────

  server.tool(
    "ask_agent",
    "Run a structured AI task via the agent-api (jira_service_triage, jira_sprint_planner, code_assistant). Returns Turkish Markdown analysis.",
    {
      task: z.enum(["jira_service_triage", "jira_sprint_planner", "code_assistant"]).describe("Task type"),
      input: z.record(z.unknown()).describe("Task input — for jira tasks: { issues: [...] }"),
      code_query: z.string().optional().describe("Custom code search query (overrides auto-generated)"),
    },
    async ({ task, input, code_query }) => {
      const { callLLM } = await import("./llm.service.js");
      const { buildPrompt, buildCodeQueryFromIssues } = await import("./task.service.js");
      const { fetchCodeContext } = await import("./qdrant.service.js");

      let codeContext = [];
      let avgScore = null;

      if (config.codeContext.enabled) {
        const query = code_query || (input?.issues ? buildCodeQueryFromIssues(input.issues) : "");
        if (query) {
          const { blocks, avgScore: a } = await fetchCodeContext({
            query,
            repo: config.codeContext.repos[0] || null,
            limit: 6,
            pathPrefix: config.codeContext.pathPrefix,
            minScore: 0.25,
          });
          codeContext = blocks;
          avgScore = a;
        }
      }

      const prompt = buildPrompt(task, input, codeContext, avgScore);
      const text = await callLLM(prompt);
      return { content: [{ type: "text", text }] };
    }
  );

  // ── Jira ─────────────────────────────────────────────────────────────────────

  server.tool(
    "get_jira_issues",
    "Fetch Jira issues using JQL query. Use currentUser() for assignee filtering.",
    {
      jql: z.string().describe("JQL query, e.g. 'project = SP AND assignee = currentUser() AND sprint in openSprints()'"),
      maxResults: z.number().int().min(1).max(100).optional().default(25),
    },
    async ({ jql, maxResults }) => {
      const { getIssues } = await import("./jira.service.js");
      const issues = await getIssues(jql, { maxResults });
      return { content: [{ type: "text", text: JSON.stringify(issues, null, 2) }] };
    }
  );

  server.tool(
    "create_jira_issue",
    "Create a new Jira issue. DRY_RUN=true returns a preview without creating.",
    {
      projectKey: z.string().describe("Jira project key, e.g. 'SP'"),
      summary: z.string().describe("Issue title/summary"),
      description: z.string().optional().describe("Issue description"),
      issuetype: z.enum(["Task", "Bug", "Story", "Epic"]).optional().default("Task"),
      priority: z.enum(["Highest", "High", "Medium", "Low", "Lowest"]).optional(),
      labels: z.array(z.string()).optional().default([]),
    },
    async (fields) => {
      const { createIssue } = await import("./jira.service.js");
      const result = await createIssue(fields);
      const label = config.dryRun ? "DRY RUN — would create:" : "Created:";
      return { content: [{ type: "text", text: `${label}\n${JSON.stringify(result, null, 2)}` }] };
    }
  );

  server.tool(
    "create_jira_comment",
    "Add a comment to a Jira issue. DRY_RUN=true adds to pending queue instead.",
    {
      issueKey: z.string().describe("Jira issue key, e.g. 'SP-123'"),
      body: z.string().describe("Comment text in plain text (Turkish preferred)"),
    },
    async ({ issueKey, body }) => {
      if (config.dryRun) {
        const { addPending } = await import("./pending.service.js");
        const action = addPending({ type: "jira_comment", title: `Yorum: ${issueKey}`, payload: { issueKey, body }, context: "MCP tool çağrısı" });
        return { content: [{ type: "text", text: `DRY RUN — Onay kuyruğuna eklendi (id: ${action.id})\n\nTaslak yorum:\n${body}` }] };
      }
      const { createComment } = await import("./jira.service.js");
      await createComment(issueKey, body);
      return { content: [{ type: "text", text: `✓ ${issueKey} issue'suna yorum eklendi.` }] };
    }
  );

  server.tool(
    "update_jira_issue",
    "Update a Jira issue status via transition. DRY_RUN=true adds to pending queue.",
    {
      issueKey: z.string().describe("Jira issue key"),
      transitionName: z.string().describe("Target status name, e.g. 'In Progress', 'Done', 'In Review'"),
    },
    async ({ issueKey, transitionName }) => {
      if (config.dryRun) {
        const { addPending } = await import("./pending.service.js");
        const action = addPending({ type: "jira_comment", title: `Geçiş: ${issueKey} → ${transitionName}`, payload: { issueKey, transitionName }, context: "MCP tool çağrısı" });
        return { content: [{ type: "text", text: `DRY RUN — Onay kuyruğuna eklendi (id: ${action.id})` }] };
      }
      const { transitionIssue } = await import("./jira.service.js");
      await transitionIssue(issueKey, transitionName);
      return { content: [{ type: "text", text: `✓ ${issueKey} → "${transitionName}" olarak güncellendi.` }] };
    }
  );

  // ── Slack ─────────────────────────────────────────────────────────────────────

  server.tool(
    "get_slack_messages",
    "Get recent messages from a Slack channel. Requires SLACK_BOT_TOKEN.",
    {
      channelId: z.string().describe("Slack channel ID (e.g. C12345) or use 'all' for configured channels"),
      hours: z.number().optional().default(24).describe("Look back this many hours"),
    },
    async ({ channelId, hours }) => {
      const { getChannelHistory, getConfiguredChannels } = await import("./slack.service.js");

      const channels = channelId === "all" ? getConfiguredChannels() : [channelId];
      if (!channels.length) return { content: [{ type: "text", text: "No channels configured. Set SLACK_CHANNEL_IDS env var." }] };

      const all = [];
      for (const ch of channels) {
        const msgs = await getChannelHistory(ch, hours);
        all.push(...msgs.map((m) => ({ channel: ch, ...m })));
      }

      if (!all.length) return { content: [{ type: "text", text: `Son ${hours} saatte mesaj bulunamadı.` }] };

      const text = all.map((m) =>
        `[${m.channel}] ${m.text}${m.replyCount ? ` (${m.replyCount} yanıt)` : ""}`
      ).join("\n");

      return { content: [{ type: "text", text }] };
    }
  );

  server.tool(
    "post_slack_message",
    "Post a message to a Slack channel or thread. DRY_RUN=true adds to pending queue.",
    {
      channel: z.string().describe("Channel ID or name"),
      text: z.string().describe("Message text (Slack mrkdwn format)"),
      thread_ts: z.string().optional().describe("Thread timestamp to reply in thread"),
    },
    async ({ channel, text, thread_ts }) => {
      if (config.dryRun) {
        const { addPending } = await import("./pending.service.js");
        const action = addPending({ type: "slack_reply", title: `Slack: ${channel}`, payload: { channel, text, thread_ts }, context: "MCP tool çağrısı" });
        return { content: [{ type: "text", text: `DRY RUN — Onay kuyruğuna eklendi (id: ${action.id})\n\nTaslak mesaj:\n${text}` }] };
      }
      const { postMessage } = await import("./slack.service.js");
      await postMessage(channel, text, thread_ts);
      return { content: [{ type: "text", text: `✓ Mesaj gönderildi: ${channel}` }] };
    }
  );

  // ── Email ─────────────────────────────────────────────────────────────────────

  server.tool(
    "get_emails",
    "Get unread emails from the last N hours (Exchange or Gmail).",
    {
      hours: z.number().optional().default(24).describe("Look back this many hours"),
    },
    async ({ hours }) => {
      const { getUnreadEmails } = await import("./email.service.js");
      const emails = await getUnreadEmails(hours);

      if (!emails.length) return { content: [{ type: "text", text: `Son ${hours} saatte okunmamış mail yok.` }] };

      const text = emails.map((e, i) =>
        `${i + 1}. [${e.date || "?"}] ${e.from}\n   Konu: ${e.subject}\n   ${e.text?.slice(0, 200) || ""}...`
      ).join("\n\n");

      return { content: [{ type: "text", text }] };
    }
  );

  server.tool(
    "create_email_draft",
    "Create an email draft for human review. Always goes to pending queue regardless of DRY_RUN.",
    {
      to: z.string().describe("Recipient email address"),
      subject: z.string().describe("Email subject"),
      body: z.string().describe("Email body text"),
      inReplyTo: z.string().optional().describe("Original email subject or ID being replied to"),
    },
    async ({ to, subject, body, inReplyTo }) => {
      const { addPending } = await import("./pending.service.js");
      const action = addPending({
        type: "email_draft",
        title: `Mail: ${subject}`,
        payload: { to, subject, body, inReplyTo },
        context: "Claude Desktop tarafından oluşturuldu",
      });
      return { content: [{ type: "text", text: `Mail taslağı onay kuyruğuna eklendi (id: ${action.id})\n\nKime: ${to}\nKonu: ${subject}\n\n${body}` }] };
    }
  );

  // ── Todos ─────────────────────────────────────────────────────────────────────

  server.tool(
    "get_todos",
    "Get todo items. Filter: 'today' (due today), 'overdue' (past due), 'pending' (all open), 'done', 'all'.",
    {
      filter: z.enum(["today", "overdue", "pending", "done", "all"]).optional().default("today"),
    },
    async ({ filter }) => {
      const { getTodos, getTodoStats } = await import("./todo.service.js");
      const todos = getTodos(filter);
      const stats = getTodoStats();

      if (!todos.length) return { content: [{ type: "text", text: `${filter} için todo bulunamadı.` }] };

      const header = `📋 Todo'lar (${filter}) — Toplam: ${stats.pending} açık, ${stats.overdue} gecikmiş\n\n`;
      const list = todos.map((t) =>
        `[${t.id}] ${t.priority === 1 ? "🔴" : t.priority === 2 ? "🟠" : "⚪"} ${t.title}` +
        (t.jira_key ? ` [${t.jira_key}]` : "") +
        (t.due_date ? ` — ${t.due_date}` : "") +
        (t.status === "done" ? " ✓" : "")
      ).join("\n");

      return { content: [{ type: "text", text: header + list }] };
    }
  );

  server.tool(
    "create_todo",
    "Create a new todo item.",
    {
      title: z.string().describe("Todo title"),
      description: z.string().optional().describe("Detailed description"),
      jira_key: z.string().optional().describe("Related Jira issue key, e.g. 'SP-123'"),
      due_date: z.string().optional().describe("Due date in YYYY-MM-DD format"),
      priority: z.number().int().min(1).max(4).optional().default(3).describe("1=critical, 2=high, 3=normal, 4=low"),
    },
    async (fields) => {
      const { createTodo } = await import("./todo.service.js");
      const todo = createTodo({ ...fields, source: "claude" });
      return { content: [{ type: "text", text: `✓ Todo oluşturuldu (id: ${todo.id}): ${todo.title}` }] };
    }
  );

  server.tool(
    "update_todo",
    "Update a todo item (mark done, change priority, update fields).",
    {
      id: z.number().int().describe("Todo ID"),
      status: z.enum(["pending", "done", "cancelled"]).optional(),
      priority: z.number().int().min(1).max(4).optional(),
      title: z.string().optional(),
      due_date: z.string().optional(),
    },
    async ({ id, ...fields }) => {
      const { updateTodo } = await import("./todo.service.js");
      const todo = updateTodo(id, fields);
      const icon = todo.status === "done" ? "✅" : "✏️";
      return { content: [{ type: "text", text: `${icon} Todo güncellendi (id: ${todo.id}): ${todo.title} [${todo.status}]` }] };
    }
  );

  // ── Pending Actions ───────────────────────────────────────────────────────────

  server.tool(
    "get_pending_actions",
    "Get actions waiting for user approval (email drafts, Slack replies, Jira comments, code patches).",
    {
      status: z.enum(["waiting", "approved", "rejected", "all"]).optional().default("waiting"),
    },
    async ({ status }) => {
      const { getPending, getAllPending } = await import("./pending.service.js");
      const actions = status === "all" ? getAllPending() : getPending(status);

      if (!actions.length) return { content: [{ type: "text", text: `Onay bekleyen aksiyon yok (${status}).` }] };

      const icons = { email_draft: "📧", slack_reply: "💬", jira_comment: "🎫", jira_create: "➕", code_patch: "💻" };
      const list = actions.map((a) =>
        `[${a.id}] ${icons[a.type] || "•"} ${a.type} — ${a.title}\n   ${a.context || ""}` +
        (a.status !== "waiting" ? ` [${a.status}]` : "")
      ).join("\n\n");

      return { content: [{ type: "text", text: `⏳ Onay Bekleyen Aksiyonlar (${actions.length}):\n\n${list}` }] };
    }
  );

  server.tool(
    "approve_action",
    "Approve a pending action and execute it.",
    {
      id: z.number().int().describe("Pending action ID from get_pending_actions"),
    },
    async ({ id }) => {
      const { approvePending } = await import("./pending.service.js");
      const result = await approvePending(id);
      return { content: [{ type: "text", text: `✅ Aksiyon ${id} onaylandı ve çalıştırıldı.\n${JSON.stringify(result.result, null, 2)}` }] };
    }
  );

  server.tool(
    "reject_action",
    "Reject (dismiss) a pending action without executing it.",
    {
      id: z.number().int().describe("Pending action ID"),
    },
    async ({ id }) => {
      const { rejectPending } = await import("./pending.service.js");
      rejectPending(id);
      return { content: [{ type: "text", text: `🚫 Aksiyon ${id} reddedildi.` }] };
    }
  );

  return server;
}
