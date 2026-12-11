// Small helpers shared by the route files

// Express 4 does not catch errors thrown inside async handlers (Express 5 does). Wrapping every async
// handler like this sends such errors to the error handler in server.js with either version.
const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

// Query parameters can be arrays/objects; only accept plain strings
const asString = value => (typeof value === 'string' ? value : undefined);

module.exports = { asyncRoute, asString };
