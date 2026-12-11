// Data layer: ALL shelter, pet, user and application data lives in the "newHome" MongoDB database.
//
// Collections (see initialization/initializeDatabase.js):
//   shelters     { _id, name, city, processingFee, pets: [petId, ...] }
//   pets         { _id, name, type, breed, age, health, traits, adoptionFee, daysAtShelter, image, views, shelterID }
//   users        { _id, username, password, admin }
//   applications { _id, user, petId, shelterId, petName, petType, petBreed, name, email, phone, address,
//                  residents, currentPets, experience, location, donation, dateSubmitted, status }
//
// Boundary rule: every function here accepts ids as plain strings and returns plain objects whose ids are
// also strings (never ObjectIds). Routes and PUG pages therefore never have to deal with ObjectId at all.
const fs = require('fs');
const path = require('path');
const { ObjectId } = require('mongodb');
const { connectToDatabase } = require('../newHomeDB');

const ABOUT_FILE = path.join(__dirname, '..', 'data', 'aboutData.json');

const PET_TYPES = ['Cat', 'Dog', 'Bird', 'Reptile', 'Other'];
const VALID_STATUSES = ['Unprocessed', 'Pending', 'Rejected', 'Approved'];


// ---------- Helpers ----------

// The collection with the given name (connectToDatabase() reuses the existing connection)
async function collection(name) {
    const db = await connectToDatabase();
    return db.collection(name);
}

// Converts a string into an ObjectId, or returns null when it is not a valid 24-character hex id.
// (ObjectId.isValid alone also accepts any 12-character string, so the pattern is checked as well.)
function toObjectId(value) {
    if (typeof value !== 'string' || !/^[0-9a-fA-F]{24}$/.test(value) || !ObjectId.isValid(value)) return null;
    return new ObjectId(value);
}

const isObjectId = value => value instanceof ObjectId || (value && value._bsontype === 'ObjectId');

// Deep copy of a database document with every ObjectId replaced by its string form
function plain(value) {
    if (isObjectId(value)) return value.toString();
    if (Array.isArray(value)) return value.map(plain);
    if (value && typeof value === 'object' && !(value instanceof Date))
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
    return value;
}

// The seed data stores some ages / fees as strings ("8"); present them as numbers so totals add up
const toNumberIfNumeric = value =>
    (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) ? Number(value) : value;

function normalizePet(pet) {
    if (!pet) return null;
    const result = plain(pet);
    result.age = toNumberIfNumeric(result.age);
    result.adoptionFee = toNumberIfNumeric(result.adoptionFee);
    return result;
}

// Connects and makes sure usernames are unique at the database level (protects against two
// simultaneous registrations of the same name).
async function init() {
    const users = await collection('users');
    try {
        await users.createIndex({ username: 1 }, { unique: true });
    } catch (err) {
        console.warn('Could not create the unique username index (duplicate usernames already exist?):', err.message);
    }
}

function getAboutData() {
    return JSON.parse(fs.readFileSync(ABOUT_FILE, 'utf8'));
}


// ---------- Shelters ----------

// A shelter without its pets array (plus the number of pets if asked for)
function basicShelter(shelter, withPetCount = false) {
    const basic = { _id: shelter._id, name: shelter.name, city: shelter.city, processingFee: shelter.processingFee };
    if (withPetCount) basic.petCount = shelter.pets.length;
    return basic;
}

async function getShelters() {
    const shelters = await collection('shelters');
    return plain(await shelters.find().sort({ _id: 1 }).toArray());
}

// The shelter (its pets are only ids) or null
async function getShelter(id) {
    const _id = toObjectId(id);
    if (!_id) return null;
    const shelters = await collection('shelters');
    return plain(await shelters.findOne({ _id }));
}

// All pet documents of a shelter (given as a shelter object), in the order the shelter lists them
async function getPetsOfShelter(shelter) {
    const ids = shelter.pets.map(toObjectId).filter(Boolean);
    const pets = await collection('pets');
    const found = (await pets.find({ _id: { $in: ids } }).toArray()).map(normalizePet);
    const byId = new Map(found.map(pet => [pet._id, pet]));
    return shelter.pets.map(id => byId.get(id)).filter(Boolean);
}

// The shelter with its pets array replaced by the full pet documents, or null
async function getShelterWithPets(id) {
    const shelter = await getShelter(id);
    if (!shelter) return null;
    return { ...shelter, pets: await getPetsOfShelter(shelter) };
}

async function addShelter({ name, city, processingFee }) {
    const shelters = await collection('shelters');
    const shelter = { name, city, processingFee, pets: [] };
    const { insertedId } = await shelters.insertOne(shelter);
    return plain({ _id: insertedId, ...shelter });
}

// Updates name / city / processingFee; returns the updated shelter or null when there is no such shelter
async function updateShelter(id, { name, city, processingFee }) {
    const _id = toObjectId(id);
    if (!_id) return null;
    const shelters = await collection('shelters');
    return plain(await shelters.findOneAndUpdate(
        { _id }, { $set: { name, city, processingFee } }, { returnDocument: 'after' }));
}

// Deletes the shelter together with all of its pets. Returns false when there is no such shelter.
async function removeShelter(id) {
    const _id = toObjectId(id);
    if (!_id) return false;
    const shelters = await collection('shelters');
    const { deletedCount } = await shelters.deleteOne({ _id });
    if (deletedCount === 0) return false;
    await (await collection('pets')).deleteMany({ shelterID: _id });
    return true;
}


// ---------- Pets ----------

async function getPet(id) {
    const _id = toObjectId(id);
    if (!_id) return null;
    const pets = await collection('pets');
    return normalizePet(await pets.findOne({ _id }));
}

// Creates the pet and adds its id to the shelter's list of pets
async function addPet(shelterId, fields, image) {
    const shelterID = toObjectId(shelterId);
    const pet = { ...fields, image, views: 0, daysAtShelter: 1, shelterID };
    const { insertedId } = await (await collection('pets')).insertOne(pet);
    await (await collection('shelters')).updateOne({ _id: shelterID }, { $push: { pets: insertedId } });
    return normalizePet({ _id: insertedId, ...pet });
}

// Saves changed fields of a pet (the pet document is re-saved, not the shelter). Returns the updated pet or null.
async function updatePet(id, fields) {
    const _id = toObjectId(id);
    if (!_id) return null;
    const pets = await collection('pets');
    return normalizePet(await pets.findOneAndUpdate({ _id }, { $set: fields }, { returnDocument: 'after' }));
}

// Deletes a pet and removes it from its shelter's list. Returns false when there is no such pet.
async function removePet(id) {
    const _id = toObjectId(id);
    if (!_id) return false;
    const pets = await collection('pets');
    const pet = await pets.findOneAndDelete({ _id });
    if (!pet) return false;
    await (await collection('shelters')).updateOne({ _id: pet.shelterID }, { $pull: { pets: _id } });
    return true;
}

// Counts one more view of the pet and returns the updated pet (or null)
async function addPetView(id) {
    const _id = toObjectId(id);
    if (!_id) return null;
    const pets = await collection('pets');
    return normalizePet(await pets.findOneAndUpdate({ _id }, { $inc: { views: 1 } }, { returnDocument: 'after' }));
}


// ---------- Applications ----------

async function getApplications() {
    const applications = await collection('applications');
    return plain(await applications.find().sort({ dateSubmitted: 1, _id: 1 }).toArray());
}

async function getApplication(id) {
    const _id = toObjectId(id);
    if (!_id) return null;
    return plain(await (await collection('applications')).findOne({ _id }));
}

// Stores a new application. userId / petId / shelterId are given as strings and saved as ObjectIds.
async function addApplication({ userId, petId, shelterId, ...fields }) {
    const application = {
        user: toObjectId(userId),
        petId: toObjectId(petId),
        shelterId: toObjectId(shelterId),
        ...fields,
        dateSubmitted: new Date().toISOString(),
        status: 'Unprocessed'
    };
    const { insertedId } = await (await collection('applications')).insertOne(application);
    return plain({ _id: insertedId, ...application });
}

// Returns the updated application, or null when there is no such application
async function updateApplicationStatus(id, status) {
    const _id = toObjectId(id);
    if (!_id) return null;
    const applications = await collection('applications');
    return plain(await applications.findOneAndUpdate({ _id }, { $set: { status } }, { returnDocument: 'after' }));
}

// The applications submitted by one user, each with the details of the pet it is for. When the pet has
// been removed since, the pet details saved with the application are used instead.
async function getApplicationsOfUser(userId) {
    const user = toObjectId(userId);
    if (!user) return [];
    const applications = plain(await (await collection('applications')).find({ user }).sort({ dateSubmitted: 1 }).toArray());

    const petIds = [...new Set(applications.map(a => a.petId))].map(toObjectId).filter(Boolean);
    const pets = await (await collection('pets')).find({ _id: { $in: petIds } }).toArray();
    const petsById = new Map(pets.map(pet => [pet._id.toString(), pet]));

    return applications.map(application => {
        const pet = petsById.get(application.petId);
        return {
            _id: application._id,
            petName: pet ? pet.name : application.petName,
            petType: pet ? pet.type : application.petType,
            petBreed: pet ? pet.breed : application.petBreed,
            status: application.status
        };
    });
}


// ---------- Users ----------

// The user with this exact username and password, or null (both must be strings, never query objects)
async function findUserByCredentials(username, password) {
    if (typeof username !== 'string' || typeof password !== 'string') return null;
    return plain(await (await collection('users')).findOne({ username, password }));
}

async function findUserById(id) {
    const _id = toObjectId(id);
    if (!_id) return null;
    return plain(await (await collection('users')).findOne({ _id }));
}

// All users as { _id, username } (passwords are never returned)
async function getUsers() {
    const users = await collection('users');
    return plain(await users.find({}, { projection: { username: 1 } }).sort({ _id: 1 }).toArray());
}

// Is the username used by a user other than excludeId?
async function isUsernameTaken(username, excludeId = null) {
    const query = { username };
    const excluded = toObjectId(excludeId);
    if (excluded) query._id = { $ne: excluded };
    return (await (await collection('users')).findOne(query, { projection: { _id: 1 } })) !== null;
}

// Creates an ordinary (non-admin) user. Returns the new user, or null when the username is already taken.
async function createUser(username, password) {
    const users = await collection('users');
    if (await isUsernameTaken(username)) return null;
    const user = { username, password, admin: false };
    try {
        const { insertedId } = await users.insertOne(user);
        return plain({ _id: insertedId, ...user });
    } catch (err) {
        if (err.code === 11000) return null;        // duplicate key: the username was just taken
        throw err;
    }
}

// Changes a user's username and password. Returns 'ok', 'notFound' or 'taken' (username already used).
async function updateUser(id, username, password) {
    const _id = toObjectId(id);
    if (!_id) return 'notFound';
    if (await isUsernameTaken(username, id)) return 'taken';
    try {
        const { matchedCount } = await (await collection('users')).updateOne({ _id }, { $set: { username, password } });
        return matchedCount === 1 ? 'ok' : 'notFound';
    } catch (err) {
        if (err.code === 11000) return 'taken';
        throw err;
    }
}

async function removeUser(id) {
    const _id = toObjectId(id);
    if (!_id) return false;
    const { deletedCount } = await (await collection('users')).deleteOne({ _id });
    return deletedCount === 1;
}

module.exports = {
    PET_TYPES, VALID_STATUSES, toObjectId,
    init, getAboutData,
    basicShelter, getShelters, getShelter, getShelterWithPets, getPetsOfShelter, addShelter, updateShelter, removeShelter,
    getPet, addPet, updatePet, removePet, addPetView,
    getApplications, getApplication, addApplication, updateApplicationStatus, getApplicationsOfUser,
    findUserByCredentials, findUserById, getUsers, createUser, updateUser, removeUser
};
