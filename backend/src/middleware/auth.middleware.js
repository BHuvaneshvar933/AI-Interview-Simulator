import jwt from "jsonwebtoken";
import { HttpError } from "../utils/httpError.js";
import User from "../models/user.model.js";

export const requireAuth = async (req, res, next) => {
  const header = req.headers.authorization || "";
  const [, token] = header.split(" ");

  if (!token) return next(new HttpError(401, "Missing Authorization token"));

  const secret = process.env.JWT_SECRET;
  if (!secret) return next(new HttpError(500, "JWT_SECRET is not set"));

  try {
    const payload = jwt.verify(token, secret);
    const user = await User.findById(payload.sub).lean();
    if (!user) return next(new HttpError(401, "Invalid token"));
    req.user = user;
    return next();
  } catch {
    return next(new HttpError(401, "Invalid token"));
  }
};
