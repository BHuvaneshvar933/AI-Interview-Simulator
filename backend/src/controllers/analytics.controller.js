import { asyncHandler } from "../utils/asyncHandler.js";
import { buildAnalytics } from "../services/analytics.service.js";

export const analytics = asyncHandler(async (req, res) => {
  const limit = req.query.limit ? Number(req.query.limit) : 100;
  const data = await buildAnalytics({ userId: req.user._id, interviewLimit: limit });
  res.json(data);
});
