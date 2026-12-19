function notFoundApiHandler(req, res) {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `API endpoint ${req.method} ${req.originalUrl} not found.`,
  });
}

function errorHandler(err, req, res, _next) {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'INVALID_JSON',
      message: 'Request body contains malformed JSON.',
    });
  }

  if (err && err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: details[0]?.message || 'Validation failed.',
      details,
    });
  }

  if (err && err.name === 'CastError') {
    return res.status(400).json({
      error: 'INVALID_ID',
      message: `Invalid value provided for "${err.path}".`,
    });
  }

  if (err && err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'shortCode';
    return res.status(409).json({
      error: 'CONFLICT',
      message: `A link with that ${field} already exists.`,
    });
  }

  const statusCode = err && (err.statusCode || err.status) ? Number(err.statusCode || err.status) : 500;
  const message =
    statusCode >= 500
      ? 'An unexpected internal server error occurred.'
      : err.message || 'Request failed.';

  if (statusCode >= 500) {
    console.error(`[Error ${statusCode}]`, err && err.message ? err.message : 'Unknown error');
  }

  return res.status(statusCode).json({
    error: statusCode >= 500 ? 'INTERNAL_ERROR' : err.code || 'REQUEST_ERROR',
    message,
  });
}

module.exports = {
  notFoundApiHandler,
  errorHandler,
};
