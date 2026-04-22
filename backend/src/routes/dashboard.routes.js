import express from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { dashboard } from "../controllers/dashboard.controller.js";

const router = express.Router();
router.get("/", requireAuth, dashboard);

export default router;
