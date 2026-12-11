// Authentication / authorization middleware.
//
// A logged-in session only stores the user's id (req.session.userId). On every request attachUser() looks that
// user up in the database and makes it available as req.user and (for the PUG pages) as the variable "user",
// so the navigation bar can adapt, and so a removed user is logged out immediately.
const store = require('./store');
const { sendErrorPage } = require('./render');
const { asyncRoute } = require('./routeUtils');

// Browsers get a redirect or an error page, API clients get JSON
function wantsHtml(req) {
    return req.method === 'GET' && req.accepts(['html', 'json']) === 'html';
}

// Loads the logged-in user (if any) for this request
const attachUser = asyncRoute(async (req, res, next) => {
    res.locals.user = null;
    req.user = null;
    if (req.session && req.session.userId) {
        const user = await store.findUserById(req.session.userId);
        if (user) {
            req.user = { id: user._id, username: user.username, admin: user.admin === true };
            res.locals.user = req.user;
        } else {
            delete req.session.userId;      // the account no longer exists
        }
    }
    next();
});

// Only logged-in users (not logged in: browsers are sent to the login page, others get 401)
function requireLogin(req, res, next) {
    if (req.user) return next();
    if (wantsHtml(req)) return res.redirect('/login');
    res.status(401).json({ error: 'You must be logged in.' });
}

// Only administrators (not logged in: as above; logged in but not an admin: 403)
function requireAdmin(req, res, next) {
    if (!req.user) return requireLogin(req, res, next);
    if (req.user.admin) return next();
    if (wantsHtml(req)) return sendErrorPage(res, 403, 'Only administrators may access this page.');
    res.status(403).json({ error: 'Administrator access required.' });
}

// Only visitors that are NOT logged in (login and registration; logged-in users are sent home)
function requireGuest(req, res, next) {
    if (!req.user) return next();
    if (wantsHtml(req)) return res.redirect('/');
    res.status(403).json({ error: 'You are already logged in.' });
}

// Only the user with the id in req.params.uID, or an administrator
function requireSelfOrAdmin(req, res, next) {
    if (req.user && (req.user.admin || req.user.id === req.params.uID)) return next();
    if (wantsHtml(req)) return sendErrorPage(res, 403, 'You may only access your own profile.');
    res.status(403).json({ error: 'You may only access your own profile.' });
}

module.exports = { attachUser, requireLogin, requireAdmin, requireGuest, requireSelfOrAdmin };
