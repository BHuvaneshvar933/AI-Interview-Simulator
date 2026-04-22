import express from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { answer, abort, list, start, state, summary } from "../controllers/interview.controller.js";

const router = express.Router();

router.use(requireAuth);

router.post("/start", start);
router.get("/", list);
router.get("/:id", state);
router.post("/:id/answer", answer);
router.post("/:id/abort", abort);
router.get("/:id/summary", summary);

export default router;
