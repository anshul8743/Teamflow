// Validates req.body against a Zod schema and replaces it with the parsed value.
module.exports = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ message: result.error.issues[0].message });
  }
  req.body = result.data;
  next();
};
