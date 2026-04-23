import mongoose from "mongoose";

const evaluationSchema = new mongoose.Schema(
  {
    understanding: { type: Number },
    approach: { type: Number },
    optimization: { type: Number },
    communication: { type: Number },
    strengths: { type: [String], default: [] },
    improvements: { type: [String], default: [] },
    feedback: { type: String },
    total: { type: Number },
  },
  { _id: false },
);

const questionSchema = new mongoose.Schema(
  {
    interviewId: { type: mongoose.Schema.Types.ObjectId, ref: "Interview", required: true },
    index: { type: Number, required: true },
    topic: { type: String, required: true },
    difficulty: { type: String, enum: ["easy", "medium", "hard"], required: true },

    kind: {
      type: String,
      enum: ["PRIMARY", "FOLLOW_UP"],
      default: "PRIMARY",
    },
    followUpOf: { type: mongoose.Schema.Types.ObjectId, ref: "Question" },

    question: { type: String, required: true },
    userAnswer: { type: String },
    evaluation: { type: evaluationSchema },
    answeredAt: { type: Date },
  },
  { timestamps: true },
);

questionSchema.index({ interviewId: 1, index: 1 }, { unique: true });

export default mongoose.model("Question", questionSchema);
