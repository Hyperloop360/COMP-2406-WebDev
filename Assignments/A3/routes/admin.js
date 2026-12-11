// Admin routes, mounted at /admin: applications, shelters and each shelter's pets
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const store = require('../lib/store');
const { pageData, sendErrorPage } = require('../lib/render');

const router = express.Router();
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

// Validates { name, city, processingFee } (and id, when requested). Returns { value } or { error }.
function parseShelterFields(body, needsId) {
    const value = {
        name: cleanString(body.name),
        city: cleanString(body.city),
        processingFee: parseNumber(body.processingFee)
    };
    if (needsId) value.id = cleanString(body.id);

    if (needsId && !/^[A-Za-z0-9_-]+$/.test(value.id))
        return { error: 'The shelter id may only contain letters, numbers, - and _.' };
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
router.get('/applications', (req, res) => {
    const applications = store.getApplications().map(a => ({
        applicationId: a.applicationId,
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
});

router.get('/applications-details', (req, res) => {
    const application = store.findApplication(req.query.id);
    if (!application) return sendError(res, 404, 'Application not found');
    res.json(application);
});

router.put('/applications-update', (req, res) => {
    const body = req.body || {};
    if (!store.VALID_STATUSES.includes(body.status)) return sendError(res, 400, 'Invalid status');
    const application = store.findApplication(body.applicationId);
    if (!application) return sendError(res, 404, 'Application not found');

    application.status = body.status;
    res.json({ message: 'Status updated', applicationId: application.applicationId, status: application.status });
});


// ---------- Shelters ----------

// HTML page for browsers, JSON for code (chosen by the Accept header)
router.get('/shelters', (req, res) => {
    const shelters = store.getShelters().map(s => store.basicShelter(s, true));
    res.format({
        html: () => res.render('shelters', pageData('Shelters', 'shelters', {
            css: ['admin.css'], scripts: ['shelters.js'], shelters
        })),
        json: () => res.json({ count: shelters.length, shelters })
    });
});

router.post('/shelters', (req, res) => {
    const { value, error } = parseShelterFields(req.body || {}, false);
    if (error) return sendError(res, 400, error);

    const shelter = store.addShelter(value);
    res.status(201).json({ message: 'Shelter added', shelter: store.basicShelter(shelter, true) });
});

router.get('/shelters/:sID', (req, res) => {
    const shelter = store.findShelter(req.params.sID);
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
});

router.put('/shelters/:sID', (req, res) => {
    const shelter = store.findShelter(req.params.sID);
    if (!shelter) return sendError(res, 404, 'Shelter not found');

    const { value, error } = parseShelterFields(req.body || {}, true);
    if (error) return sendError(res, 400, error);
    if (value.id !== shelter.id && store.findShelter(value.id))
        return sendError(res, 409, `A shelter with id "${value.id}" already exists.`);

    store.updateShelter(shelter, value);
    res.json({ message: 'Shelter updated', shelter: store.basicShelter(shelter, true) });
});

router.delete('/shelters/:sID', (req, res) => {
    if (!store.removeShelter(req.params.sID)) return sendError(res, 404, 'Shelter not found');
    res.json({ message: 'Shelter deleted' });
});


// ---------- Pets of a shelter ----------

router.post('/shelters/:sID/pets', upload.single('image'), (req, res) => {
    const shelter = store.findShelter(req.params.sID);
    if (!shelter) {
        deleteUploadedFile(req.file);
        return sendError(res, 404, 'Shelter not found');
    }
    const { value, error } = parsePetFields(req.body || {}, undefined);
    if (error) {
        deleteUploadedFile(req.file);
        return sendError(res, 400, error);
    }

    const pet = {
        id: store.takeNextId('nextPetId', 'p', store.petIdInUse),
        ...value,
        image: req.file ? 'images/' + req.file.filename : DEFAULT_PET_IMAGE,
        views: 0,
        daysAtShelter: 1
    };
    shelter.pets.push(pet);
    store.saveShelter(shelter);
    res.status(201).json({ message: 'Pet added', pet });
});

router.put('/shelters/:sID/pets/:pID', upload.single('image'), (req, res) => {
    const shelter = store.findShelter(req.params.sID);
    const pet = shelter && shelter.pets.find(p => p.id === req.params.pID);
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

    Object.assign(pet, value, { image });
    store.saveShelter(shelter);
    res.json({ message: 'Pet updated', pet });
});

router.delete('/shelters/:sID/pets/:pID', (req, res) => {
    const shelter = store.findShelter(req.params.sID);
    const index = shelter ? shelter.pets.findIndex(p => p.id === req.params.pID) : -1;
    if (index === -1) return sendError(res, 404, 'Pet not found');

    shelter.pets.splice(index, 1);
    store.saveShelter(shelter);
    res.json({ message: 'Pet deleted' });
});

module.exports = router;
