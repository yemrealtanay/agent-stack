import { Router } from "express";
import { getChannelHistory } from "../services/slack.service.js";
import { config } from "../config/index.js";

const router = Router();

router.get("/messages", async (req, res, next) => {
  try {
    const hours = parseFloat(req.query.hours) || 0.1;
    const channels = config.slack.channelIds;
    if (!channels.length) {
      return res.json({ messages: [], count: 0 });
    }
    const results = await Promise.all(
      channels.map((id) => getChannelHistory(id, hours).catch(() => []))
    );
    const messages = results
      .flat()
      .sort((a, b) => parseFloat(a.ts || 0) - parseFloat(b.ts || 0));
    res.json({ messages, count: messages.length });
  } catch (err) {
    next(err);
  }
});

export default router;
