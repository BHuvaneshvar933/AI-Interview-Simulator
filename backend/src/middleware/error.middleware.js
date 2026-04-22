export const notFound = (req, res) => {
  res.status(404).json({ error: "Not found" });
};

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  const isZod = err?.name === "ZodError";
  const status = isZod ? 400 : Number(err?.statusCode) || 500;
  const message = isZod ? "Invalid request" : err?.message || "Internal server error";
  res.status(status).json({ error: message });
};
