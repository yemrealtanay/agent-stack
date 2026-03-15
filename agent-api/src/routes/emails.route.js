import { Router } from "express";
import { getUnreadEmails } from "../services/email.service.js";

const router = Router();

router.get("/unread", async (req, res, next) => {
  try {
    const hours = parseFloat(req.query.hours) || 0.25;
    const emails = await getUnreadEmails(hours);
    res.json({ emails, count: emails.length });
  } catch (err) {
    next(err);
  }
});

export default router;
