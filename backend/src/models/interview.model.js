import mongoose from "mongoose";

const interviewSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    role: {
      type: String,
      enum: ["intern", "sde1"],
      required: true,
    },
    mode: {
      type: String,
      enum: ["technical", "behavioral", "mixed"],
      default: "technical",
    },
    topics: {
      type: [String],
      default: [],
    },

    status: {
      type: String,
      enum: ["ONGOING", "COMPLETED", "ABORTED"],
      default: "ONGOING",
    },
    stage: {
      type: String,
      enum: ["INTRO", "QUESTION", "FEEDBACK", "COMPLETED"],
      default: "INTRO",
    },

    maxQuestions: { type: Number, default: 5 },
    currentQuestionIndex: { type: Number, default: 0 },
    currentDifficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "easy",
    },

    // Stored as plain JS objects for simplicity.
    topicStats: { type: Object, default: {} },
    askedTopicCounts: { type: Object, default: {} },

    finalScore: { type: Number },
    startedAt: { type: Date, default: () => new Date() },
    endedAt: { type: Date },
  },
  { timestamps: true },
);

export default mongoose.model("Interview", interviewSchema);
