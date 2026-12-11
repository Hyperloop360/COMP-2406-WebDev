// Login, registration and logout
const express = require('express');
const store = require('../lib/store');
const { pageData } = require('../lib/render');
const { requireLogin, requireGuest } = require('../lib/auth');
const { asyncRoute } = require('../lib/routeUtils');

const router = express.Router();

// Starts a fresh session for the user (a new session id prevents session fixation), then calls done(err)
function logIn(req, userId, done) {
    req.session.regenerate(err => {
        if (err) return done(err);
        req.session.userId = userId;
        done(null);
    });
}

// Redirect home once the session has been saved (so the next request already sees the login)
function finishLogin(req, res, next, userId) {
    logIn(req, userId, err => {
        if (err) return next(err);
        req.session.save(saveErr => (saveErr ? next(saveErr) : res.redirect('/')));
    });
}

// Text typed into a form field: only strings are accepted (never objects/arrays), trimmed when asked
const field = (value, trim = false) => (typeof value === 'string' ? (trim ? value.trim() : value) : '');

const renderLogin = (res, error, username = '', status = 200) =>
    res.status(status).render('login', pageData('Login', 'login', { error, username }));
const renderRegister = (res, error, username = '', status = 200) =>
    res.status(status).render('register', pageData('Register', 'login', { error, username }));


// ---------- Login ----------

router.get('/login', requireGuest, (req, res) => renderLogin(res, null));

router.post('/login', requireGuest, asyncRoute(async (req, res, next) => {
    const body = req.body || {};
    const username = field(body.username, true);
    const user = await store.findUserByCredentials(username, field(body.password));
    if (!user) return renderLogin(res, 'Invalid username or password.', username, 401);
    finishLogin(req, res, next, user._id);
}));


// ---------- Registration ----------

router.get('/register', requireGuest, (req, res) => renderRegister(res, null));

router.post('/register', requireGuest, asyncRoute(async (req, res, next) => {
    const body = req.body || {};
    const username = field(body.username, true);
    const password = field(body.password);

    if (!username || !password) return renderRegister(res, 'Please enter both a username and a password.', username, 400);
    const user = await store.createUser(username, password);     // null when the username is already used
    if (!user) return renderRegister(res, `The username "${username}" is already taken.`, username, 409);
    finishLogin(req, res, next, user._id);
}));


// ---------- Logout ----------

router.get('/logout', requireLogin, (req, res, next) => {
    req.session.destroy(err => {
        if (err) return next(err);
        res.clearCookie('connect.sid');
        res.redirect('/');
    });
});

module.exports = router;
