// Routes for the pages and API calls used by visitors: home, about, browsing, pet details, applying.
// Only "/" and "/about" are open to everyone; everything else requires a logged-in user.
const express = require('express');
const store = require('../lib/store');
const { pageData, sendErrorPage } = require('../lib/render');
const { requireLogin } = require('../lib/auth');
const { asyncRoute, asString } = require('../lib/routeUtils');

const router = express.Router();
const BACK_TEXT = '\u2190 Back to Browsing';

const feeTotal = (pet, shelter) => Number(pet.adoptionFee) + Number(shelter.processingFee);

// Where the "back to browsing" link of a pet's pages goes: the browse page with the pet's shelter selected
const browseHref = shelterId => `/browse?shelterId=${encodeURIComponent(shelterId)}`;


// ---------- Open pages ----------

router.get('/', (req, res) => {
    res.render('index', pageData('Home', 'home'));
});

router.get('/about', (req, res) => {
    res.render('about', pageData('About', 'about', store.getAboutData()));
});


// ---------- Pages for logged-in users ----------

// The shelter list is rendered into the drop-down. When returning from a pet page (?shelterId=...) that
// shelter is preselected; browse.js then requests its pets from the server.
router.get('/browse', requireLogin, asyncRoute(async (req, res) => {
    const shelters = (await store.getShelters()).map(s => store.basicShelter(s));
    const requestedId = asString(req.query.shelterId);
    res.render('browse', pageData('Browse', 'browse', {
        scripts: ['browse.js'],
        shelters,
        selectedShelterId: shelters.some(s => s._id === requestedId) ? requestedId : ''
    }));
}));

// Pet details page. Counts a view every time it is displayed. The shelter is found through the pet,
// so only the petId is needed (a shelterId, when given, is not trusted or used).
router.get('/details', requireLogin, asyncRoute(async (req, res) => {
    const petId = asString(req.query.petId);
    if (!petId) return sendErrorPage(res, 400, 'A petId is required.', '/browse', BACK_TEXT);

    const pet = await store.addPetView(petId);
    if (!pet) return sendErrorPage(res, 404, 'Pet not found.', '/browse', BACK_TEXT);
    const shelter = await store.getShelter(pet.shelterID);
    if (!shelter) return sendErrorPage(res, 404, 'Shelter not found.', '/browse', BACK_TEXT);

    res.render('pet', pageData('Pet Details', 'browse', {
        pet, shelter, backHref: browseHref(shelter._id), total: feeTotal(pet, shelter)
    }));
}));

router.get('/apply', requireLogin, asyncRoute(async (req, res) => {
    const pet = await store.getPet(asString(req.query.petId));
    const shelter = pet && await store.getShelter(pet.shelterID);
    if (!shelter) return sendErrorPage(res, 404, 'Pet or shelter not found.', '/browse', BACK_TEXT);

    res.render('apply', pageData('Application', 'browse', {
        scripts: ['apply.js'], pet, shelter, total: feeTotal(pet, shelter)
    }));
}));


// ---------- API routes ----------

// /shelters returns basic info for all shelters; /shelters?id=<_id> returns one shelter (its pets are only ids)
router.get('/shelters', requireLogin, asyncRoute(async (req, res) => {
    if (req.query.id === undefined)
        return res.json((await store.getShelters()).map(s => store.basicShelter(s)));
    const shelter = await store.getShelter(asString(req.query.id));
    if (!shelter) return res.status(404).json({ error: 'Shelter not found' });
    res.json(shelter);
}));

// One pet by id (the shelter is not needed any more)
router.get('/shelters/pets', requireLogin, asyncRoute(async (req, res) => {
    const pet = await store.getPet(asString(req.query.petId));
    if (!pet) return res.status(404).json({ error: 'Pet not found' });
    res.json(pet);
}));

// The full pet objects of one shelter
router.get('/shelters/:sID/pets', requireLogin, asyncRoute(async (req, res) => {
    const shelter = await store.getShelter(req.params.sID);
    if (!shelter) return res.status(404).json({ error: 'Shelter not found' });
    res.json(await store.getPetsOfShelter(shelter));
}));

// Stores a new application for the logged-in user (with the date and an "Unprocessed" status)
router.post('/submit-application', requireLogin, asyncRoute(async (req, res) => {
    const body = req.body || {};
    const pet = await store.getPet(asString(body.petId));
    if (!pet) return res.status(400).json({ error: 'Unknown pet' });

    const clean = value => (typeof value === 'string' || typeof value === 'number') ? String(value).trim() : '';
    const fields = {
        name: clean(body.name), email: clean(body.email), phone: clean(body.phone), address: clean(body.address),
        residents: clean(body.residents), currentPets: clean(body.currentPets), experience: clean(body.experience),
        location: clean(body.location), donation: clean(body.donation)
    };
    for (const required of ['name', 'email', 'phone', 'address', 'residents'])
        if (!fields[required]) return res.status(400).json({ error: `The ${required} must not be blank.` });

    const application = await store.addApplication({
        userId: req.user.id, petId: pet._id, shelterId: pet.shelterID,
        petName: pet.name, petType: pet.type, petBreed: pet.breed,      // kept in case the pet is removed later
        ...fields
    });
    res.status(201).json({ message: 'Application received', applicationId: application._id });
}));

module.exports = router;
