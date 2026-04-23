import { asyncHandler } from "../utils/asyncHandler.js";
import { buildAnalytics } from "../services/analytics.service.js";

export const dashboard = asyncHandler(async (req, res) => {
  const data = await buildAnalytics({ userId: req.user._id, interviewLimit: 50 });

  const weakAreas = data.topicStats.slice(0, 3).map((t) => ({ topic: t.topic, avg: t.avgScore }));
  const strongAreas = data.topicStats.slice(-3).reverse().map((t) => ({ topic: t.topic, avg: t.avgScore }));

  res.json({
    totals: data.totals,
    weakAreas,
    strongAreas,
    trend: data.trend.slice(-10),
    rubric: {
      understanding: Math.round(data.rubric.understanding * 10) / 10,
      approach: Math.round(data.rubric.approach * 10) / 10,
      optimization: Math.round(data.rubric.optimization * 10) / 10,
      communication: Math.round(data.rubric.communication * 10) / 10,
    },
    suggestedNextTopics: data.suggestions.weakTopics,
    suggestedFocus: {
      dimension: data.suggestions.weakestDimension,
      advice: data.suggestions.advice,
    },
  });
});
