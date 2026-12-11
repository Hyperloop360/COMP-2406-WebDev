// New Home Animal Rescue (Paws & Claws) - Assignment 4 (Express + PUG + MongoDB + sessions)
const path = require('path');
const express = require('express');
const session = require('express-session');
const store = require('./lib/store');
const { connectToDatabase } = require('./newHomeDB');
const { sendErrorPage } = require('./lib/render');
const { attachUser } = require('./lib/auth');

const PORT = 3000;
const app = express();

// ---------- Settings & middleware ----------
app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));

// Converts data to JSON that is safe to place inside a <script> block of a PUG page
app.locals.toJSON = data => JSON.stringify(data === undefined ? null : data)
    .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

app.use(express.static(path.join(__dirname, 'public')));  // css, js and images (no session needed for these)
app.use(express.json());                                  // JSON bodies
app.use(express.urlencoded({ extended: false }));         // form submissions

// Sessions: only the id of the logged-in user is stored in the session (in memory, so everyone is logged
// out when the server restarts). saveUninitialized: false means visitors that never log in get no cookie.
app.use(session({
    secret: 'new-home-animal-rescue-comp2406-a4',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' }
}));
app.use(attachUser);      // makes the logged-in user available to every route and PUG page (variable "user")

// ---------- Routes ----------
app.use('/', require('./routes/auth'));       // /login, /register, /logout
app.use('/', require('./routes/public'));     // pages and API for visitors / logged-in users
app.use('/', require('./routes/users'));      // /users/:uID
app.use('/admin', require('./routes/admin')); // administrators only

// ---------- 404 and error handling ----------
app.use((req, res) => {
    if (req.method === 'GET' && req.accepts(['html', 'json']) === 'html')
        return sendErrorPage(res, 404, 'Page not found.');
    res.status(404).json({ error: 'Not Found' });
});

// Bad JSON bodies, rejected image uploads, database errors, etc.
app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || (err.name === 'MulterError' ? 400 : 500);
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
});

// ---------- Start ----------
// Connect to MongoDB first so that a missing database is reported immediately
async function start() {
    try {
        await connectToDatabase();
        await store.init();
    } catch (err) {
        console.error('Could not connect to MongoDB. Is the MongoDB server running?');
        process.exit(1);
    }
    app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
}
start();
