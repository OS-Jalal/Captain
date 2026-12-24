export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what) => new HttpError(404, `${what} not found`);

export function errorHandler(err, _req, res, _next) {
  if (err.code === 11000) err = new HttpError(409, 'Already exists');
  // body-parser and http-errors mark messages that are safe to show with `expose`
  const status = err instanceof HttpError || err.expose ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    message: status === 500 ? 'Internal server error' : err.message,
    ...(err.details && { details: err.details }),
  });
}
