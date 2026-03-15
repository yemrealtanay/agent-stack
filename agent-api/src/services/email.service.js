/**
 * Email Service
 * Exchange (IMAP) + Gmail (OAuth2) — provider factory pattern
 * Switch: EMAIL_PROVIDER=exchange|gmail
 */

import { config } from "../config/index.js";

/**
 * Get unread emails from the last N hours
 */
export async function getUnreadEmails(hours = 24) {
  if (config.email.provider === "gmail") {
    return getGmailEmails(hours);
  }
  return getExchangeEmails(hours);
}

/**
 * Mark email as read (provider-aware)
 */
export async function markAsRead(uid) {
  if (config.email.provider === "gmail") {
    return markGmailRead(uid);
  }
  return markExchangeRead(uid);
}

// ─── Exchange / IMAP ──────────────────────────────────────────────────────────

async function getExchangeEmails(hours) {
  const { default: Imap } = await import("node-imap");
  const { simpleParser } = await import("mailparser");

  const { host, user, password, port, tls } = config.email;
  if (!host || !user || !password) {
    throw new Error("EMAIL_HOST, EMAIL_USER, EMAIL_PASSWORD are required for Exchange");
  }

  return new Promise((resolve, reject) => {
    const imap = new Imap({ user, password, host, port, tls, tlsOptions: { rejectUnauthorized: false } });
    const since = new Date(Date.now() - hours * 3600 * 1000);
    const results = [];

    imap.once("ready", () => {
      imap.openBox("INBOX", true, (err) => {
        if (err) { imap.end(); return reject(err); }

        imap.search([["SINCE", since], "UNSEEN"], (err, uids) => {
          if (err) { imap.end(); return reject(err); }
          if (!uids || uids.length === 0) { imap.end(); return resolve([]); }

          const fetch = imap.fetch(uids.slice(-50), { bodies: "" });

          fetch.on("message", (msg) => {
            let raw = "";
            msg.on("body", (stream) => {
              stream.on("data", (chunk) => { raw += chunk.toString("utf8"); });
            });
            msg.once("end", async () => {
              try {
                const parsed = await simpleParser(raw);
                results.push({
                  uid: msg.seqno,
                  subject: parsed.subject || "(No subject)",
                  from: parsed.from?.text || "",
                  date: parsed.date?.toISOString() || null,
                  text: (parsed.text || "").slice(0, 1000),
                  html: null,
                });
              } catch {}
            });
          });

          fetch.once("error", reject);
          fetch.once("end", () => { imap.end(); resolve(results); });
        });
      });
    });

    imap.once("error", reject);
    imap.connect();
  });
}

async function markExchangeRead(uid) {
  const { default: Imap } = await import("node-imap");
  const { host, user, password, port, tls } = config.email;

  return new Promise((resolve, reject) => {
    const imap = new Imap({ user, password, host, port, tls, tlsOptions: { rejectUnauthorized: false } });

    imap.once("ready", () => {
      imap.openBox("INBOX", false, (err) => {
        if (err) { imap.end(); return reject(err); }
        imap.addFlags(uid, "\\Seen", (err) => {
          imap.end();
          err ? reject(err) : resolve({ ok: true, uid });
        });
      });
    });

    imap.once("error", reject);
    imap.connect();
  });
}

// ─── Gmail ────────────────────────────────────────────────────────────────────

async function getGmailEmails(hours) {
  // Gmail uses OAuth2 via N8N credential — this path is for direct API use
  // Requires GMAIL_ACCESS_TOKEN env var (obtained via OAuth2 flow)
  const accessToken = process.env.GMAIL_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error("GMAIL_ACCESS_TOKEN is required for Gmail provider. Set EMAIL_PROVIDER=exchange for IMAP.");
  }

  const after = Math.floor((Date.now() - hours * 3600 * 1000) / 1000);
  const query = `is:unread after:${after}`;

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=50`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!listRes.ok) {
    const err = await listRes.text();
    throw new Error(`Gmail API error: ${err}`);
  }

  const listData = await listRes.json();
  const messages = listData.messages || [];

  const results = await Promise.all(
    messages.slice(0, 20).map(async (m) => {
      const res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const data = await res.json();
      const headers = data.payload?.headers || [];
      const get = (name) => headers.find((h) => h.name === name)?.value || "";
      const snippet = data.snippet || "";

      return {
        uid: m.id,
        subject: get("Subject") || "(No subject)",
        from: get("From"),
        date: get("Date"),
        text: snippet,
      };
    })
  );

  return results;
}

async function markGmailRead(uid) {
  const accessToken = process.env.GMAIL_ACCESS_TOKEN;
  if (!accessToken) throw new Error("GMAIL_ACCESS_TOKEN required");

  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${uid}/modify`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ removeLabelIds: ["UNREAD"] }),
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gmail mark-read error: ${err}`);
  }

  return { ok: true, uid };
}
