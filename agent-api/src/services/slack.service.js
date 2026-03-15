/**
 * Slack Service
 * Post messages via webhook + read channel history via Bot Token
 */

import { config } from "../config/index.js";

/**
 * Post a message via incoming webhook (existing pattern)
 */
export async function postWebhookMessage(text) {
  const { webhookUrl } = config.slack;
  if (!webhookUrl) throw new Error("SLACK_WEBHOOK_URL is required");

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`Slack webhook error: ${err}`);
  }

  return { ok: true };
}

/**
 * Call Slack Web API (requires Bot Token)
 */
async function slackApi(method, params = {}) {
  const { botToken } = config.slack;
  if (!botToken) throw new Error("SLACK_BOT_TOKEN is required for this operation");

  const res = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${botToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  const data = await res.json();
  if (!data.ok) throw new Error(`Slack API error (${method}): ${data.error}`);
  return data;
}

/**
 * Post a message to a channel (requires Bot Token)
 */
export async function postMessage(channel, text, thread_ts = null) {
  if (config.dryRun) {
    return { dryRun: true, channel, text, thread_ts };
  }

  const params = { channel, text };
  if (thread_ts) params.thread_ts = thread_ts;
  return slackApi("chat.postMessage", params);
}

/**
 * Get recent messages from a channel
 */
export async function getChannelHistory(channelId, hours = 24) {
  const oldest = String(Math.floor(Date.now() / 1000) - hours * 3600);
  const data = await slackApi("conversations.history", {
    channel: channelId,
    oldest,
    limit: 100,
  });

  return (data.messages || [])
    .filter((m) => m.type === "message" && !m.subtype)
    .map((m) => ({
      ts: m.ts,
      user: m.user || null,
      text: m.text || "",
      reactions: (m.reactions || []).map((r) => ({ name: r.name, count: r.count })),
      replyCount: m.reply_count || 0,
    }));
}

/**
 * Get DMs (im history) for the bot user
 */
export async function getDMHistory(channelId, hours = 24) {
  return getChannelHistory(channelId, hours);
}

/**
 * List configured channels from env
 */
export function getConfiguredChannels() {
  return config.slack.channelIds;
}
