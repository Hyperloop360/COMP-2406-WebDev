// Data layer: all shelter / application data lives in memory, and shelters are
// persisted to data/shelters/*.json (one file per shelter) so changes survive a restart.
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SHELTERS_DIR = path.join(DATA_DIR, 'shelters');
const NEXT_IDS_FILE = path.join(DATA_DIR, 'nextIDs.json');
const ABOUT_FILE = path.join(DATA_DIR, 'aboutData.json');

const PET_TYPES = ['Cat', 'Dog', 'Bird', 'Reptile', 'Other'];
const VALID_STATUSES = ['Unprocessed', 'Pending', 'Rejected', 'Approved'];

let shelters = [];                 // full shelter objects (with pets)
const shelterFiles = new Map();    // shelterId -> path of its .json file
let applications = [];             // submitted applications (memory only, as in A2)
let nextApplicationNumber = 1;


// ---------- Loading ----------

// Read every .json file in data/shelters/ and make sure nextIDs.json exists
function init() {
    shelters = [];
    shelterFiles.clear();
    fs.readdirSync(SHELTERS_DIR)
        .filter(file => path.extname(file).toLowerCase() === '.json')
        .forEach(file => {
            const filePath = path.join(SHELTERS_DIR, file);
            const shelter = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            shelters.push(shelter);
            shelterFiles.set(shelter.id, filePath);
        });
    shelters.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

    if (!fs.existsSync(NEXT_IDS_FILE)) createNextIdsFile();
}

// Fallback: derive the next ids from the data we loaded
function createNextIdsFile() {
    const numberOf = id => parseInt(String(id).replace(/\D/g, ''), 10) || 0;
    const allPets = shelters.flatMap(s => s.pets);
    const ids = {
        nextShelterId: Math.max(0, ...shelters.map(s => numberOf(s.id))) + 1,
        nextPetId: Math.max(0, ...allPets.map(p => numberOf(p.id))) + 1
    };
    fs.writeFileSync(NEXT_IDS_FILE, JSON.stringify(ids, null, 2));
}

function getAboutData() {
    return JSON.parse(fs.readFileSync(ABOUT_FILE, 'utf8'));
}


// ---------- Lookups ----------

const getShelters = () => shelters;
const findShelter = id => shelters.find(s => s.id === id);
const findPet = (shelterId, petId) => {
    const shelter = findShelter(shelterId);
    return shelter ? shelter.pets.find(p => p.id === petId) : undefined;
};
const petIdInUse = id => shelters.some(s => s.pets.some(p => p.id === id));

// A shelter without its pets array (plus the number of pets if asked for)
function basicShelter(shelter, withPetCount = false) {
    const basic = { id: shelter.id, name: shelter.name, city: shelter.city, processingFee: shelter.processingFee };
    if (withPetCount) basic.petCount = shelter.pets.length;
    return basic;
}


// ---------- Ids ----------

// Take the next unused id from nextIDs.json and increase the stored counter.
// (Synchronous read-modify-write, so two requests can never receive the same id.)
function takeNextId(field, prefix, isInUse) {
    const ids = JSON.parse(fs.readFileSync(NEXT_IDS_FILE, 'utf8'));
    let id;
    do {
        id = prefix + ids[field];
        ids[field]++;
    } while (isInUse(id));   // skip ids a user may have typed in manually
    fs.writeFileSync(NEXT_IDS_FILE, JSON.stringify(ids, null, 2));
    return id;
}


// ---------- Saving shelters ----------

// Small files, so a synchronous write keeps concurrent edits from interleaving
function saveShelter(shelter) {
    fs.writeFileSync(shelterFiles.get(shelter.id), JSON.stringify(shelter, null, 2));
}

// Creates the shelter and its data/shelters/<id>.json file
function addShelter({ name, city, processingFee }) {
    const id = takeNextId('nextShelterId', 's', findShelter);
    const shelter = { id, name, city, processingFee, pets: [] };
    shelters.push(shelter);
    shelterFiles.set(id, path.join(SHELTERS_DIR, id + '.json'));
    saveShelter(shelter);
    return shelter;
}

function removeShelter(id) {
    const index = shelters.findIndex(s => s.id === id);
    if (index === -1) return false;
    fs.unlinkSync(shelterFiles.get(id));
    shelterFiles.delete(id);
    shelters.splice(index, 1);
    return true;
}

// Update a shelter's id/name/city/fee. The id may change, so the file mapping
// (and file name, when it was named after the id) and applications follow along.
function updateShelter(shelter, { id, name, city, processingFee }) {
    const oldId = shelter.id;
    const oldFile = shelterFiles.get(oldId);
    Object.assign(shelter, { id, name, city, processingFee });

    if (id !== oldId) {
        let newFile = oldFile;
        if (path.basename(oldFile) === oldId + '.json') {
            newFile = path.join(SHELTERS_DIR, id + '.json');
            fs.renameSync(oldFile, newFile);
        }
        shelterFiles.delete(oldId);
        shelterFiles.set(id, newFile);
        applications.filter(a => a.shelterId === oldId).forEach(a => { a.shelterId = id; });
    }
    saveShelter(shelter);
}


// ---------- Applications ----------

const getApplications = () => applications;
const findApplication = id => applications.find(a => a.applicationId === id);

function addApplication(fields) {
    const application = {
        applicationId: 'a' + nextApplicationNumber++,
        dateSubmitted: new Date().toISOString(),
        status: 'Unprocessed',
        ...fields
    };
    applications.push(application);
    return application;
}

module.exports = {
    PET_TYPES, VALID_STATUSES,
    init, getAboutData, getShelters, findShelter, findPet, petIdInUse, basicShelter,
    takeNextId, saveShelter, addShelter, removeShelter, updateShelter,
    getApplications, findApplication, addApplication
};
