import express from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { analytics } from "../controllers/analytics.controller.js";

const router = express.Router();
router.get("/", requireAuth, analytics);

export default router;
