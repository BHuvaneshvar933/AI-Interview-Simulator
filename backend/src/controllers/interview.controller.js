import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import * as interviewService from "../services/interview.service.js";

const startSchema = z.object({
  role: z.enum(["intern", "sde1"]),
  mode: z.enum(["technical", "behavioral", "mixed"]).default("technical"),
  topics: z.array(z.string()).optional(),
  maxQuestions: z.number().int().min(1).max(20).optional(),
});

const answerSchema = z.object({
  answer: z.string().min(1).max(20000),
});

export const start = asyncHandler(async (req, res) => {
  const body = startSchema.parse(req.body);
  const data = await interviewService.startInterview({
    userId: req.user._id,
    role: body.role,
    mode: body.mode,
    topics: body.topics,
    maxQuestions: body.maxQuestions,
  });
  res.json(data);
});

export const state = asyncHandler(async (req, res) => {
  const data = await interviewService.getInterviewState({
    userId: req.user._id,
    interviewId: req.params.id,
  });
  res.json(data);
});

export const answer = asyncHandler(async (req, res) => {
  const body = answerSchema.parse(req.body);
  const data = await interviewService.submitAnswer({
    userId: req.user._id,
    interviewId: req.params.id,
    answer: body.answer,
  });
  res.json(data);
});

export const summary = asyncHandler(async (req, res) => {
  const data = await interviewService.getInterviewSummary({
    userId: req.user._id,
    interviewId: req.params.id,
  });
  res.json(data);
});

export const list = asyncHandler(async (req, res) => {
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const data = await interviewService.listInterviews({ userId: req.user._id, limit });
  res.json({ interviews: data });
});

export const abort = asyncHandler(async (req, res) => {
  const data = await interviewService.abortInterview({
    userId: req.user._id,
    interviewId: req.params.id,
  });
  res.json(data);
});
