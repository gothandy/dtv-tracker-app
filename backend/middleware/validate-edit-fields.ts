import type { RequestHandler } from 'express';

export function validateEditFields(...allowedFields: string[]): RequestHandler {
  const allowed = new Set(allowedFields);
  return (req, res, next) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ success: false, error: 'Edit request must be a JSON object' });
      return;
    }

    const unknown = Object.keys(body).filter(field => !allowed.has(field));
    if (unknown.length) {
      res.status(400).json({ success: false, error: `Unrecognised edit fields: ${unknown.join(', ')}` });
      return;
    }

    next();
  };
}
