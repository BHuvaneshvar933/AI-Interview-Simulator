import { asyncHandler } from "../utils/asyncHandler.js";
import Interview from "../models/interview.model.js";
import Question from "../models/question.model.js";

export const dashboard = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const interviews = await Interview.find({ userId }).sort({ createdAt: -1 }).limit(50).lean();
  const interviewIds = interviews.map((i) => i._id);

  const questions = await Question.find({ interviewId: { $in: interviewIds } }).lean();

  const topicAgg = {};
  for (const q of questions) {
    const topic = q.topic;
    const total = q?.evaluation?.total;
    if (typeof total !== "number") continue;
    topicAgg[topic] ||= { sum: 0, count: 0, avg: 0 };
    topicAgg[topic].sum += total;
    topicAgg[topic].count += 1;
  }
  for (const t of Object.keys(topicAgg)) {
    topicAgg[t].avg = topicAgg[t].sum / topicAgg[t].count; // out of 40
  }

  const topicList = Object.entries(topicAgg)
    .map(([topic, s]) => ({ topic, avg: Math.round((s.avg / 40) * 100) }))
    .sort((a, b) => a.avg - b.avg);

  const weakAreas = topicList.slice(0, 3);
  const strongAreas = topicList.slice(-3).reverse();

  const completed = interviews.filter((i) => i.status === "COMPLETED");
  const trend = completed
    .slice(0, 10)
    .reverse()
    .map((i) => ({ interviewId: i._id, score: i.finalScore ?? null, endedAt: i.endedAt }));

  res.json({
    totals: {
      interviews: interviews.length,
      completed: completed.length,
    },
    weakAreas,
    strongAreas,
    trend,
    suggestedNextTopics: weakAreas.map((w) => w.topic),
  });
});
