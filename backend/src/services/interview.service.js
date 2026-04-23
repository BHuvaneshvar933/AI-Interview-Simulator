import Interview from "../models/interview.model.js";
import Question from "../models/question.model.js";
import { generateFollowUpQuestion, generateInsights, generateQuestion, evaluateAnswer } from "./ai.service.js";
import { HttpError } from "../utils/httpError.js";

const clampScore = (n) => {
  const x = Number(n);
  if (Number.isNaN(x)) return 0;
  return Math.max(0, Math.min(10, x));
};

const totalFromEval = (ev) =>
  clampScore(ev?.understanding) +
  clampScore(ev?.approach) +
  clampScore(ev?.optimization) +
  clampScore(ev?.communication);

const nextDifficultyFromTotal = (total) => {
  // total is out of 40
  if (total >= 32) return "hard";
  if (total >= 22) return "medium";
  return "easy";
};

const bumpDifficulty = (difficulty) => {
  if (difficulty === "easy") return "medium";
  if (difficulty === "medium") return "hard";
  return "hard";
};

const shouldFollowUp = ({ topic, total, askedInTopic }) => {
  const t = String(topic || "").toUpperCase();
  // Follow-ups are most valuable on strong answers, and should not spam.
  if (askedInTopic >= 2) return false;
  if (total < 30) return false;
  // HR follow-ups can be useful but keep them rarer.
  if (t === "HR") return total >= 34;
  return true;
};

const normalizeTopics = (topics, mode) => {
  const baseTechnical = ["DSA", "DBMS", "OS", "SYSTEM_DESIGN"];
  const baseBehavioral = ["HR"];

  const fallback =
    mode === "behavioral" ? baseBehavioral : mode === "mixed" ? [...baseTechnical, ...baseBehavioral] : baseTechnical;

  const t = (topics || [])
    .map((x) => String(x).trim().toUpperCase())
    .filter(Boolean);

  const unique = Array.from(new Set(t));
  return unique.length ? unique : fallback;
};

const pickNextTopic = (interview) => {
  const topics = interview.topics || [];
  const stats = interview.topicStats || {};
  const counts = interview.askedTopicCounts || {};

  // Prefer weakest topic (avg below threshold). If none are weak, rotate by least asked.
  const scored = topics.map((t) => {
    const s = stats[t];
    const avg = s?.avg ?? null;
    return { topic: t, avg, asked: counts[t] || 0 };
  });

  const weak = scored
    .filter((x) => x.avg !== null)
    .sort((a, b) => a.avg - b.avg);

  if (weak.length && weak[0].avg < 22) return weak[0].topic; // 22/40 ~= 55%

  // If no stats yet, or all decent, choose the least asked topic.
  scored.sort((a, b) => a.asked - b.asked);
  return scored[0]?.topic || "DSA";
};

const updateTopicStats = (interview, topic, total) => {
  const stats = interview.topicStats || {};
  const prev = stats[topic] || { sum: 0, count: 0, avg: 0 };
  const sum = (prev.sum || 0) + total;
  const count = (prev.count || 0) + 1;
  const avg = sum / count;
  stats[topic] = { sum, count, avg };
  interview.topicStats = stats;

  const counts = interview.askedTopicCounts || {};
  counts[topic] = (counts[topic] || 0) + 1;
  interview.askedTopicCounts = counts;
};

const computeFinalScore = async (interviewId) => {
  const questions = await Question.find({ interviewId }).lean();
  if (!questions.length) return 0;
  const totals = questions.map((q) => q?.evaluation?.total ?? 0);
  const avgTotal = totals.reduce((a, b) => a + b, 0) / totals.length; // out of 40
  return Math.round((avgTotal / 40) * 100);
};

const deterministicInsights = (interview) => {
  const stats = interview.topicStats || {};
  const entries = Object.entries(stats)
    .map(([topic, s]) => ({ topic, avg: Number(s?.avg ?? 0) }))
    .sort((a, b) => b.avg - a.avg);

  const strengths = entries.slice(0, 2).map((e) => e.topic);
  const weaknesses = entries.slice(-2).reverse().map((e) => e.topic);
  const nextTopics = weaknesses.length ? weaknesses : (interview.topics || []).slice(0, 2);

  const plan = nextTopics.length
    ? `Focus next on ${nextTopics.join(", ")}. Review fundamentals, then do 3-5 targeted problems/questions per topic and rewrite your answer with clearer structure.`
    : "Practice structured answers and revisit fundamentals.";

  return { strengths, weaknesses, nextTopics, plan };
};

export const startInterview = async ({ userId, role, mode, topics, maxQuestions }) => {
  const normalizedTopics = normalizeTopics(topics, mode);

  const interview = await Interview.create({
    userId,
    role,
    mode,
    topics: normalizedTopics,
    maxQuestions: maxQuestions ?? 5,
    stage: "QUESTION",
    status: "ONGOING",
    currentQuestionIndex: 0,
    currentDifficulty: "easy",
  });

  const topic = normalizedTopics[0];
  const questionText = await generateQuestion({ role, topic, difficulty: "easy", mode });

  await Question.create({
    interviewId: interview._id,
    index: 0,
    topic,
    difficulty: "easy",
    question: questionText,
  });

  const asked = { ...(interview.askedTopicCounts || {}) };
  asked[topic] = 1;
  interview.askedTopicCounts = asked;
  await interview.save();

  return {
    interviewId: interview._id,
    stage: interview.stage,
    question: {
      index: 0,
      topic,
      difficulty: "easy",
      text: questionText,
    },
  };
};

export const getInterviewState = async ({ userId, interviewId }) => {
  const interview = await Interview.findById(interviewId).lean();
  if (!interview) throw new HttpError(404, "Interview not found");
  if (String(interview.userId) !== String(userId)) throw new HttpError(403, "Forbidden");

  const current = await Question.findOne({ interviewId, index: interview.currentQuestionIndex }).lean();
  const lastAnswered = await Question.findOne({ interviewId, userAnswer: { $exists: true, $ne: null } })
    .sort({ index: -1 })
    .lean();

  return {
    interview: {
      id: interview._id,
      status: interview.status,
      stage: interview.stage,
      role: interview.role,
      mode: interview.mode,
      topics: interview.topics,
      currentQuestionIndex: interview.currentQuestionIndex,
      maxQuestions: interview.maxQuestions,
      currentDifficulty: interview.currentDifficulty,
      finalScore: interview.finalScore,
    },
    currentQuestion: current
      ? {
          index: current.index,
          topic: current.topic,
          difficulty: current.difficulty,
          text: current.question,
          answered: Boolean(current.userAnswer),
        }
      : null,
    lastFeedback: lastAnswered?.evaluation || null,
  };
};

export const submitAnswer = async ({ userId, interviewId, answer }) => {
  const interview = await Interview.findById(interviewId);
  if (!interview) throw new HttpError(404, "Interview not found");
  if (String(interview.userId) !== String(userId)) throw new HttpError(403, "Forbidden");
  if (interview.status !== "ONGOING") throw new HttpError(400, "Interview is not ongoing");

  const q = await Question.findOne({ interviewId, index: interview.currentQuestionIndex });
  if (!q) throw new HttpError(400, "No active question found");
  if (q.userAnswer) throw new HttpError(400, "Question already answered");

  q.userAnswer = String(answer ?? "");
  q.answeredAt = new Date();

  const ev = await evaluateAnswer({ question: q.question, answer: q.userAnswer, topic: q.topic });
  const total = totalFromEval(ev);
  q.evaluation = {
    understanding: clampScore(ev.understanding),
    approach: clampScore(ev.approach),
    optimization: clampScore(ev.optimization),
    communication: clampScore(ev.communication),
    strengths: Array.isArray(ev.strengths) ? ev.strengths.map(String).slice(0, 6) : [],
    improvements: Array.isArray(ev.improvements) ? ev.improvements.map(String).slice(0, 6) : [],
    feedback: String(ev.feedback ?? "").slice(0, 1000),
    total,
  };
  await q.save();

  updateTopicStats(interview, q.topic, total);

  const nextIndex = interview.currentQuestionIndex + 1;
  const finished = nextIndex >= interview.maxQuestions;

  if (finished) {
    interview.status = "COMPLETED";
    interview.stage = "COMPLETED";
    interview.endedAt = new Date();
    interview.finalScore = await computeFinalScore(interviewId);
    await interview.save();

    const insights = deterministicInsights(interview);

    let aiInsights = null;
    if (String(process.env.AI_INSIGHTS || "").toLowerCase() === "true") {
      const summaryText = `Role=${interview.role}, mode=${interview.mode}, topics=${(interview.topics || []).join(",")}, topicStats=${JSON.stringify(
        interview.topicStats || {},
      )}`;
      aiInsights = await generateInsights({ sessionSummary: summaryText });
    }

    return {
      status: "COMPLETED",
      feedback: q.evaluation,
      finalScore: interview.finalScore,
      insights,
      aiInsights,
    };
  }

  const askedCounts = interview.askedTopicCounts || {};
  const askedInTopic = askedCounts[q.topic] || 0;

  // Adaptive next step:
  // - Strong answer: ask a follow-up (deeper) in the same topic sometimes.
  // - Weak answer: keep same topic but simplify.
  // - Otherwise: rotate using weakest/least-asked topic logic.
  let nextTopic = pickNextTopic(interview);
  let nextDifficulty = nextDifficultyFromTotal(total);
  let kind = "PRIMARY";
  let followUpOf = null;

  if (total < 16) {
    nextTopic = q.topic;
    nextDifficulty = "easy";
  } else if (shouldFollowUp({ topic: q.topic, total, askedInTopic })) {
    nextTopic = q.topic;
    nextDifficulty = bumpDifficulty(q.difficulty);
    kind = "FOLLOW_UP";
    followUpOf = q._id;
  }

  const nextQuestionText =
    kind === "FOLLOW_UP"
      ? await generateFollowUpQuestion({
          role: interview.role,
          topic: nextTopic,
          difficulty: nextDifficulty,
          mode: interview.mode,
          previousQuestion: q.question,
          answer: q.userAnswer,
          evaluation: q.evaluation,
        })
      : await generateQuestion({
          role: interview.role,
          topic: nextTopic,
          difficulty: nextDifficulty,
          mode: interview.mode,
        });

  await Question.create({
    interviewId,
    index: nextIndex,
    topic: nextTopic,
    difficulty: nextDifficulty,
    kind,
    followUpOf,
    question: nextQuestionText,
  });

  interview.currentQuestionIndex = nextIndex;
  interview.currentDifficulty = nextDifficulty;
  await interview.save();

  return {
    status: "ONGOING",
    feedback: q.evaluation,
    nextQuestion: {
      index: nextIndex,
      topic: nextTopic,
      difficulty: nextDifficulty,
      text: nextQuestionText,
    },
  };
};

export const abortInterview = async ({ userId, interviewId }) => {
  const interview = await Interview.findById(interviewId);
  if (!interview) throw new HttpError(404, "Interview not found");
  if (String(interview.userId) !== String(userId)) throw new HttpError(403, "Forbidden");
  if (interview.status !== "ONGOING") return { status: interview.status };

  interview.status = "ABORTED";
  interview.stage = "COMPLETED";
  interview.endedAt = new Date();
  await interview.save();
  return { status: "ABORTED" };
};

export const getInterviewSummary = async ({ userId, interviewId }) => {
  const interview = await Interview.findById(interviewId).lean();
  if (!interview) throw new HttpError(404, "Interview not found");
  if (String(interview.userId) !== String(userId)) throw new HttpError(403, "Forbidden");

  const questions = await Question.find({ interviewId }).sort({ index: 1 }).lean();
  const insights = deterministicInsights(interview);

  return {
    interview: {
      id: interview._id,
      role: interview.role,
      mode: interview.mode,
      topics: interview.topics,
      status: interview.status,
      finalScore: interview.finalScore,
      startedAt: interview.startedAt,
      endedAt: interview.endedAt,
      topicStats: interview.topicStats || {},
    },
    questions: questions.map((q) => ({
      index: q.index,
      topic: q.topic,
      difficulty: q.difficulty,
      kind: q.kind,
      followUpOf: q.followUpOf,
      question: q.question,
      userAnswer: q.userAnswer,
      evaluation: q.evaluation,
    })),
    insights,
  };
};

export const listInterviews = async ({ userId, limit = 20 }) => {
  const items = await Interview.find({ userId }).sort({ createdAt: -1 }).limit(Math.min(100, limit)).lean();
  return items.map((i) => ({
    id: i._id,
    status: i.status,
    role: i.role,
    mode: i.mode,
    topics: i.topics,
    finalScore: i.finalScore,
    startedAt: i.startedAt,
    endedAt: i.endedAt,
  }));
};
