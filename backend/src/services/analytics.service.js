import Interview from "../models/interview.model.js";
import Question from "../models/question.model.js";

const toPct = (total40) => Math.round((Number(total40 || 0) / 40) * 100);

const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

export const buildAnalytics = async ({ userId, interviewLimit = 100 }) => {
  const interviews = await Interview.find({ userId }).sort({ createdAt: -1 }).limit(Math.min(500, interviewLimit)).lean();
  const completed = interviews.filter((i) => i.status === "COMPLETED");

  const interviewIds = interviews.map((i) => i._id);
  const questions = await Question.find({ interviewId: { $in: interviewIds } }).lean();

  const topicAgg = {}; // topic -> { totals: number[], dims: {u,a,o,c}[] }
  const dimAgg = { understanding: [], approach: [], optimization: [], communication: [], total: [] };

  for (const q of questions) {
    const topic = String(q.topic || "UNKNOWN");
    const ev = q.evaluation;
    if (!ev) continue;
    const total = typeof ev.total === "number" ? ev.total : null;
    if (total === null) continue;

    topicAgg[topic] ||= { totals: [], dims: { understanding: [], approach: [], optimization: [], communication: [] }, last: null };
    topicAgg[topic].totals.push(total);
    topicAgg[topic].dims.understanding.push(Number(ev.understanding || 0));
    topicAgg[topic].dims.approach.push(Number(ev.approach || 0));
    topicAgg[topic].dims.optimization.push(Number(ev.optimization || 0));
    topicAgg[topic].dims.communication.push(Number(ev.communication || 0));
    dimAgg.total.push(total);
    dimAgg.understanding.push(Number(ev.understanding || 0));
    dimAgg.approach.push(Number(ev.approach || 0));
    dimAgg.optimization.push(Number(ev.optimization || 0));
    dimAgg.communication.push(Number(ev.communication || 0));

    const answeredAt = q.answeredAt || q.updatedAt || q.createdAt;
    if (!topicAgg[topic].last || answeredAt > topicAgg[topic].last.answeredAt) {
      topicAgg[topic].last = { total, answeredAt };
    }
  }

  const topicStats = Object.entries(topicAgg)
    .map(([topic, s]) => ({
      topic,
      attempts: s.totals.length,
      avgTotal: avg(s.totals),
      avgScore: toPct(avg(s.totals)),
      lastScore: s.last ? toPct(s.last.total) : null,
      lastAt: s.last?.answeredAt ?? null,
      rubricAvg: {
        understanding: avg(s.dims.understanding),
        approach: avg(s.dims.approach),
        optimization: avg(s.dims.optimization),
        communication: avg(s.dims.communication),
      },
    }))
    .sort((a, b) => a.avgScore - b.avgScore);

  const rubric = {
    understanding: avg(dimAgg.understanding),
    approach: avg(dimAgg.approach),
    optimization: avg(dimAgg.optimization),
    communication: avg(dimAgg.communication),
    avgTotal: avg(dimAgg.total),
    avgScore: toPct(avg(dimAgg.total)),
  };

  const trend = completed
    .slice(0, 20)
    .reverse()
    .map((i) => ({ interviewId: i._id, score: i.finalScore ?? null, endedAt: i.endedAt }));

  const weakTopics = topicStats.slice(0, 3).map((t) => t.topic);
  const strongTopics = topicStats.slice(-3).reverse().map((t) => t.topic);

  const dims = [
    { key: "understanding", v: rubric.understanding },
    { key: "approach", v: rubric.approach },
    { key: "optimization", v: rubric.optimization },
    { key: "communication", v: rubric.communication },
  ].sort((a, b) => a.v - b.v);

  const weakestDimension = dims[0]?.key || "understanding";
  const dimensionAdvice = {
    understanding: "Restate the problem, define inputs/outputs, and confirm assumptions before solving.",
    approach: "Lead with a clear plan, justify the data structure/algorithm, and narrate steps.",
    optimization: "Always state time/space complexity and discuss better alternatives or constraints.",
    communication: "Use a structured explanation (bullets/steps), and call out edge cases explicitly.",
  };

  return {
    totals: {
      interviews: interviews.length,
      completed: completed.length,
      avgFinalScore: completed.length ? Math.round(avg(completed.map((i) => Number(i.finalScore || 0)))) : 0,
      lastFinalScore: completed[0]?.finalScore ?? null,
    },
    trend,
    topicStats,
    rubric,
    suggestions: {
      weakTopics,
      strongTopics,
      weakestDimension,
      advice: dimensionAdvice[weakestDimension],
    },
  };
};
