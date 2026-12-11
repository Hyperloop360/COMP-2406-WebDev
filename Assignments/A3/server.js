// Paws & Claws - Assignment 3 (Express + PUG)
const path = require('path');
const express = require('express');
const store = require('./lib/store');
const { pageData, sendErrorPage } = require('./lib/render');
const adminRouter = require('./routes/admin');

const PORT = 3000;
const app = express();

// ---------- Settings & middleware ----------
app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));

// Converts data to JSON that is safe to place inside a <script> block of a PUG page
app.locals.toJSON = data => JSON.stringify(data === undefined ? null : data)
    .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

app.use(express.json());                                  // JSON bodies
app.use(express.urlencoded({ extended: false }));         // form submissions
app.use(express.static(path.join(__dirname, 'public')));  // css, js and images

// Query parameters can be arrays/objects; only accept plain strings
const asString = value => (typeof value === 'string' ? value : undefined);

// ---------- Page routes ----------

app.get('/', (req, res) => {
    res.render('index', pageData('Home', 'home'));
});

app.get('/about', (req, res) => {
    res.render('about', pageData('About', 'about', store.getAboutData()));
});

// The shelter list is rendered into the drop-down. When returning from a pet page
// (?shelterId=...) that shelter's data is injected so it is shown without any request.
app.get('/browse', (req, res) => {
    const selected = store.findShelter(asString(req.query.shelterId));
    res.render('browse', pageData('Browse', 'browse', {
        scripts: ['browse.js'],
        shelters: store.getShelters().map(s => store.basicShelter(s)),
        initialShelter: selected || null
    }));
});

// Pet details page. Counts a view every time it is displayed.
app.get('/details', (req, res) => {
    const petId = asString(req.query.petId);
    const shelterId = asString(req.query.shelterId);
    const backHref = shelterId ? `/browse?shelterId=${encodeURIComponent(shelterId)}` : '/browse';
    const backText = '\u2190 Back to Browsing';

    if (!petId || !shelterId)
        return sendErrorPage(res, 400, 'Both a petId and a shelterId are required.', backHref, backText);
    const shelter = store.findShelter(shelterId);
    if (!shelter) return sendErrorPage(res, 404, 'Shelter not found.', '/browse', backText);
    const pet = store.findPet(shelterId, petId);
    if (!pet) return sendErrorPage(res, 404, 'Pet not found.', backHref, backText);

    pet.views = (pet.views || 0) + 1;
    store.saveShelter(shelter);          // persists the counter across server restarts

    res.render('pet', pageData('Pet Details', 'browse', {
        pet, shelter, backHref,
        total: pet.adoptionFee + shelter.processingFee
    }));
});

app.get('/apply', (req, res) => {
    const shelter = store.findShelter(asString(req.query.shelterId));
    const pet = shelter && store.findPet(shelter.id, asString(req.query.petId));
    if (!pet) return sendErrorPage(res, 404, 'Pet or shelter not found.', '/browse', '\u2190 Back to Browsing');

    res.render('apply', pageData('Application', 'browse', {
        scripts: ['apply.js'], pet, shelter,
        total: pet.adoptionFee + shelter.processingFee
    }));
});

// ---------- API routes ----------

// /shelters returns basic info for all shelters; /shelters?id=s1 returns one full shelter
app.get('/shelters', (req, res) => {
    if (req.query.id === undefined)
        return res.json(store.getShelters().map(s => store.basicShelter(s)));
    const shelter = store.findShelter(asString(req.query.id));
    if (!shelter) return res.status(404).json({ error: 'Shelter not found' });
    res.json(shelter);
});

app.get('/shelters/pets', (req, res) => {
    const pet = store.findPet(asString(req.query.shelterId), asString(req.query.petId));
    if (!pet) return res.status(404).json({ error: 'Pet not found' });
    res.json(pet);
});

// Adds an id, submission date and "Unprocessed" status, then stores the application
app.post('/submit-application', (req, res) => {
    const body = req.body || {};
    const pet = store.findPet(body.shelterId, body.petId);
    if (!pet) return res.status(400).json({ error: 'Unknown petId / shelterId' });

    const clean = value => (value === undefined || value === null) ? '' : String(value).trim();
    const application = store.addApplication({
        petId: pet.id, shelterId: body.shelterId, petType: pet.type,
        name: clean(body.name), email: clean(body.email), phone: clean(body.phone),
        address: clean(body.address), residents: clean(body.residents),
        currentPets: clean(body.currentPets), experience: clean(body.experience),
        location: clean(body.location), donation: clean(body.donation)
    });
    res.status(201).json({ message: 'Application received', applicationId: application.applicationId });
});

// ---------- Admin routes (shelters & applications) ----------
app.use('/admin', adminRouter);

// ---------- 404 and error handling ----------
app.use((req, res) => {
    if (req.method === 'GET' && req.accepts(['html', 'json']) === 'html')
        return sendErrorPage(res, 404, 'Page not found.');
    res.status(404).json({ error: 'Not Found' });
});

// Bad JSON bodies, rejected image uploads, etc.
app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || (err.name === 'MulterError' ? 400 : 500);
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
});

store.init();
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
