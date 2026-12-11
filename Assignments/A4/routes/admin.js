// Admin routes, mounted at /admin (administrators only): applications, users, shelters and each shelter's pets
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const store = require('../lib/store');
const { pageData, sendErrorPage } = require('../lib/render');
const { requireAdmin } = require('../lib/auth');
const { asyncRoute } = require('../lib/routeUtils');

const router = express.Router();
router.use(requireAdmin);          // every /admin route is for administrators only
const IMAGE_DIR = path.join(__dirname, '..', 'public', 'images');
const DEFAULT_PET_IMAGE = 'images/unknownPet.jpg';


// ---------- Image uploads (multer) ----------

const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

// Save uploads into public/images, with a timestamp in the name so it is always unique
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, IMAGE_DIR),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const base = path.basename(file.originalname, ext).replace(/[^a-z0-9_-]/gi, '_').slice(0, 40) || 'pet';
        cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}-${base}${ext}`);
    }
});

// Only accept image files
const fileFilter = (req, file, cb) => {
    const isImage = file.mimetype.startsWith('image/') &&
        ALLOWED_IMAGE_EXTENSIONS.includes(path.extname(file.originalname).toLowerCase());
    if (isImage) return cb(null, true);
    const error = new Error('Only image files (jpg, png, gif, webp) are allowed');
    error.status = 400;
    cb(error);
};

// upload.single("image") only touches multipart requests; plain JSON requests pass straight through
const upload = multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });

function deleteUploadedFile(file) {
    if (file) fs.unlink(file.path, () => {});
}


// ---------- Validation helpers ----------

const cleanString = value =>
    (typeof value === 'string' || typeof value === 'number') ? String(value).trim() : '';

// Number from a number or a non-blank numeric string; NaN otherwise
function parseNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '') return Number(value);
    return NaN;
}

const isValidAmount = n => Number.isFinite(n) && n >= 0;

// Validates { name, city, processingFee }. Returns { value } or { error }.
function parseShelterFields(body) {
    const value = {
        name: cleanString(body.name),
        city: cleanString(body.city),
        processingFee: parseNumber(body.processingFee)
    };

    if (!value.name) return { error: 'The shelter name must not be blank.' };
    if (!value.city) return { error: 'The shelter city must not be blank.' };
    if (!isValidAmount(value.processingFee)) return { error: 'The processing fee must be a number (0 or more).' };
    return { value };
}

// Traits may arrive as an array (JSON) or a comma-separated string (FormData)
function parseTraits(traits) {
    const list = Array.isArray(traits) ? traits : String(traits || '').split(',');
    return list.map(cleanString).filter(trait => trait !== '');
}

// Validates a pet's editable fields. currentType lets an existing pet keep a legacy type (e.g. "Parrot").
function parsePetFields(body, currentType) {
    const value = {
        name: cleanString(body.name),
        type: cleanString(body.type),
        breed: cleanString(body.breed),
        age: parseNumber(body.age),
        adoptionFee: parseNumber(body.adoptionFee),
        health: cleanString(body.health),
        traits: parseTraits(body.traits)
    };
    for (const field of ['name', 'breed', 'health'])
        if (!value[field]) return { error: `The pet's ${field} must not be blank.` };
    if (!store.PET_TYPES.includes(value.type) && value.type !== currentType)
        return { error: `The pet type must be one of: ${store.PET_TYPES.join(', ')}.` };
    if (!isValidAmount(value.age)) return { error: 'The pet\'s age must be a number (0 or more).' };
    if (!isValidAmount(value.adoptionFee)) return { error: 'The adoption fee must be a number (0 or more).' };
    if (value.traits.length === 0) return { error: 'The pet must have at least one trait.' };
    return { value };
}

const sendError = (res, status, message) => res.status(status).json({ error: message });

// ---------- Applications ----------

const formatDate = iso => new Date(iso).toLocaleString();

// Rendered page: the applications are injected (no request from the browser on load)
router.get('/applications', asyncRoute(async (req, res) => {
    const applications = (await store.getApplications()).map(a => ({
        _id: a._id,
        dateSubmitted: formatDate(a.dateSubmitted),
        shelterId: a.shelterId,
        petId: a.petId,
        petType: a.petType,
        status: a.status
    }));
    res.render('applications', pageData('Applications', 'applications', {
        css: ['applications.css'], scripts: ['applications.js'],
        applications, statuses: store.VALID_STATUSES
    }));
}));

router.get('/applications-details', asyncRoute(async (req, res) => {
    const application = await store.getApplication(req.query.id);
    if (!application) return sendError(res, 404, 'Application not found');
    res.json(application);
}));

router.put('/applications-update', asyncRoute(async (req, res) => {
    const body = req.body || {};
    if (!store.VALID_STATUSES.includes(body.status)) return sendError(res, 400, 'Invalid status');
    const application = await store.updateApplicationStatus(body.applicationId, body.status);
    if (!application) return sendError(res, 404, 'Application not found');

    res.json({ message: 'Status updated', applicationId: application._id, status: application.status });
}));


// ---------- Users ----------

// HTML page for browsers; for code (Accept: application/json) an array of { id, username } (no passwords)
router.get('/users', asyncRoute(async (req, res) => {
    const users = await store.getUsers();
    res.format({
        html: () => res.render('users', pageData('Users', 'users', {
            css: ['admin.css'], scripts: ['users.js'], users
        })),
        json: () => res.json(users.map(u => ({ id: u._id, username: u.username })))
    });
}));

router.delete('/users/:uID', asyncRoute(async (req, res) => {
    if (req.params.uID === req.user.id)
        return sendError(res, 400, 'You cannot delete the account you are logged in with.');
    if (!(await store.removeUser(req.params.uID))) return sendError(res, 404, 'User not found');
    res.json({ message: 'User deleted' });
}));


// ---------- Shelters ----------

// HTML page for browsers, JSON for code (chosen by the Accept header)
router.get('/shelters', asyncRoute(async (req, res) => {
    const shelters = (await store.getShelters()).map(s => store.basicShelter(s, true));
    res.format({
        html: () => res.render('shelters', pageData('Shelters', 'shelters', {
            css: ['admin.css'], scripts: ['shelters.js'], shelters
        })),
        json: () => res.json({ count: shelters.length, shelters })
    });
}));

router.post('/shelters', asyncRoute(async (req, res) => {
    const { value, error } = parseShelterFields(req.body || {});
    if (error) return sendError(res, 400, error);

    const shelter = await store.addShelter(value);
    res.status(201).json({ message: 'Shelter added', shelter: store.basicShelter(shelter, true) });
}));

// JSON version: the shelter with its pets as full pet objects
router.get('/shelters/:sID', asyncRoute(async (req, res) => {
    const shelter = await store.getShelterWithPets(req.params.sID);
    res.format({
        html: () => {
            if (!shelter) return sendErrorPage(res, 404, 'Shelter not found.', '/admin/shelters', '\u2190 Back to Shelters');
            res.render('shelterInfo', pageData('Shelter Information', 'shelters', {
                css: ['admin.css'], scripts: ['shelterInfo.js'],
                shelter, petTypes: store.PET_TYPES, defaultImage: DEFAULT_PET_IMAGE
            }));
        },
        json: () => shelter ? res.json(shelter) : sendError(res, 404, 'Shelter not found')
    });
}));

router.put('/shelters/:sID', asyncRoute(async (req, res) => {
    const { value, error } = parseShelterFields(req.body || {});
    if (error) return sendError(res, 400, error);

    const shelter = await store.updateShelter(req.params.sID, value);
    if (!shelter) return sendError(res, 404, 'Shelter not found');
    res.json({ message: 'Shelter updated', shelter: store.basicShelter(shelter, true) });
}));

router.delete('/shelters/:sID', asyncRoute(async (req, res) => {
    if (!(await store.removeShelter(req.params.sID))) return sendError(res, 404, 'Shelter not found');
    res.json({ message: 'Shelter deleted' });
}));


// ---------- Pets of a shelter ----------

// The pet, provided it exists and belongs to the shelter named in the URL (otherwise null)
async function findPetOfShelter(shelterId, petId) {
    const pet = await store.getPet(petId);
    return pet && pet.shelterID === shelterId ? pet : null;
}

router.post('/shelters/:sID/pets', upload.single('image'), asyncRoute(async (req, res) => {
    const shelter = await store.getShelter(req.params.sID);
    if (!shelter) {
        deleteUploadedFile(req.file);
        return sendError(res, 404, 'Shelter not found');
    }
    const { value, error } = parsePetFields(req.body || {}, undefined);
    if (error) {
        deleteUploadedFile(req.file);
        return sendError(res, 400, error);
    }

    const pet = await store.addPet(shelter._id, value, req.file ? 'images/' + req.file.filename : DEFAULT_PET_IMAGE);
    res.status(201).json({ message: 'Pet added', pet });
}));

router.put('/shelters/:sID/pets/:pID', upload.single('image'), asyncRoute(async (req, res) => {
    const pet = await findPetOfShelter(req.params.sID, req.params.pID);
    if (!pet) {
        deleteUploadedFile(req.file);
        return sendError(res, 404, 'Pet not found');
    }
    const body = req.body || {};
    const { value, error } = parsePetFields(body, pet.type);
    if (error) {
        deleteUploadedFile(req.file);
        return sendError(res, 400, error);
    }

    // New upload wins; otherwise keep the image name sent (only existing site images are allowed)
    let image = pet.image;
    if (req.file) image = 'images/' + req.file.filename;
    else if (typeof body.image === 'string' && /^images\/[\w.-]+$/.test(body.image)
             && fs.existsSync(path.join(IMAGE_DIR, path.basename(body.image))))
        image = body.image;

    const updatedPet = await store.updatePet(pet._id, { ...value, image });     // the pet is re-saved, not the shelter
    res.json({ message: 'Pet updated', pet: updatedPet });
}));

router.delete('/shelters/:sID/pets/:pID', asyncRoute(async (req, res) => {
    const pet = await findPetOfShelter(req.params.sID, req.params.pID);
    if (!pet) return sendError(res, 404, 'Pet not found');

    await store.removePet(pet._id);
    res.json({ message: 'Pet deleted' });
}));

module.exports = router;
