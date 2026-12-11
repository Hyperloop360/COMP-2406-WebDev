// User profile routes. A user may only see / change their own profile; administrators may use any profile.
const express = require('express');
const store = require('../lib/store');
const { pageData, sendErrorPage } = require('../lib/render');
const { requireLogin, requireSelfOrAdmin } = require('../lib/auth');
const { asyncRoute } = require('../lib/routeUtils');

const router = express.Router();

// Profile page: username / password form and the applications this user has submitted
router.get('/users/:uID', requireLogin, requireSelfOrAdmin, asyncRoute(async (req, res) => {
    const profile = await store.findUserById(req.params.uID);
    if (!profile) return sendErrorPage(res, 404, 'User not found.', '/', '\u2190 Back to Home');

    const applications = await store.getApplicationsOfUser(profile._id);
    res.render('userProfile', pageData('Profile', req.user.id === profile._id ? 'profile' : 'users', {
        scripts: ['userProfile.js'], css: ['admin.css', 'applications.css'], profile, applications
    }));
}));

// Changes the username and password (JSON body: { username, password })
router.put('/users/:uID', requireLogin, requireSelfOrAdmin, asyncRoute(async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password)
        return res.status(400).json({ error: 'A username and a password are required.' });

    const result = await store.updateUser(req.params.uID, username.trim(), password);
    if (result === 'notFound') return res.status(404).json({ error: 'User not found' });
    if (result === 'taken') return res.status(409).json({ error: `The username "${username.trim()}" is already taken.` });
    res.json({ message: 'Profile updated', username: username.trim() });
}));

module.exports = router;
