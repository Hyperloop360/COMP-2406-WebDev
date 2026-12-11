// This code will re-populate the shelters and pets collections of the
// MongoDB database called newHome each time that it runs. It will also reset
// the users collection to its initial state and clear out all applications.
const { MongoClient, ObjectId } = require("mongodb");

const fs = require('fs');
const path = require('path');

const MONGO_URL = "mongodb://localhost:27017";
const DB_NAME = "newHome"; // This is the name of our database
const SHELTERS_DIR = path.join(__dirname, "shelters");


// This function will read the shelter information from the shelters folder and return an array of them
async function loadShelters() {
    // Get all the JSON files
    const files = fs.readdirSync(SHELTERS_DIR).filter(f => f.endsWith(".json"));

    // Go through each file, read it and add it to an array
    const shelters = [];
    for (const file of files) {
        const fullPath = path.join(SHELTERS_DIR, file);
        const raw = fs.readFileSync(fullPath, "utf-8");
        try {
            const json = JSON.parse(raw);
            shelters.push(json);
        } catch (err) {
            console.error(`Invalid JSON in file ${file}:`, err);
        }
    }
    return shelters;
}

// Populate the pets and shelters collections ... each will look as shown below:
// Pets {                                   Shelters {
//      _id: ObjectId,                           _id: ObjectId,
//      name: String,                            name: String,
//      type: String,                            city: String,
//      breed: String,                           processingFee: String,
//      age: Number,                             pets: [ObjectId, ObjectId, ObjectId, ...] // just pet IDs
//      health: String,                     }
//      traits: [String],
//      adoptionFee: Number,
//      daysAtShelter: Number,
//      image: String,
//      views: Number,
//      shelter: ObjectId
// }
async function populateSheltersAndPets(db) {
    // Get all the shelters as an array
    const shelters = await loadShelters();
    if (shelters.length === 0) {
        console.error('No valid shelter JSON files found.');
        return;
    }
    // Reset the shelters and pets collection every time we run this
    await db.dropCollection("pets").catch(() => {});
    const pCol = db.collection("pets");

    await db.dropCollection("shelters").catch(() => {});
    const sCol = db.collection("shelters");

    // Now extract each pet one at a time from each shelter
    const petsToInsert = [];
    const sheltersToInsert = [];
    for(const s of shelters) {
        const newShelterID = new ObjectId(); // Generate a new ID

        const petIDs = [];
        for (const p of s.pets) {
            const newPetID = new ObjectId(); // Generate a new ID
            petsToInsert.push({
                _id: newPetID,    // Use the new ID instead of old one
                name: p.name,
                type: p.type,
                breed: p.breed,
                age: p.age,
                health: p.health,
                traits: p.traits,
                adoptionFee: p.adoptionFee,
                daysAtShelter: p.daysAtShelter,
                image: p.image,
                views: p.views,
                shelterID: newShelterID   // keep a back reference to the shelter
            });
            petIDs.push(newPetID);
        };
        sheltersToInsert.push({
            _id: newShelterID,
            name: s.name,
            city: s.city,
            processingFee: s.processingFee,
            pets: petIDs
        });
    };

    // Add the shelter data to the collection
    await pCol.insertMany(petsToInsert);
    await sCol.insertMany(sheltersToInsert);

    console.log(`Inserted ${petsToInsert.length} pets into ${DB_NAME}.pets`);     
    console.log(`Inserted ${sheltersToInsert.length} shelters into ${DB_NAME}.shelters`);     
}


// Populate the users collection with 10 users ... only the first one will have admin privileges
async function populateUsers(db) {
    // Reset the collection every time we run this
    await db.dropCollection("users").catch(() => {});

    const names = ["admin", "Mateo", "Aisha", "Soren", "Yuki", "Priya", "Luke", "Laura", "Thiago", "Freya"];
    const users = names.map(name => ({
        username: name,
        password: name,
        admin: false
    }));

    // Make the first user an admin
    users[0].admin = true;

    // Add the users to the collection
    try{
		let result = await db.collection("users").insertMany(users);
		console.log(result.insertedCount + ` users successfully added (should be ${names.length}).`);
	} catch (err) {
		console.error("Error inserting users:", err);
		throw err;
	}     
}

// Create a blank applications collection
async function populateApplications(db) {
    // Reset the collection every time we run this
    await db.dropCollection("applications").catch(() => {});
    await db.createCollection("applications");
    console.log("Reinitialized applications to empty");     
}

// This code will populate the "newHome" database
async function main() {
    const client = new MongoClient(MONGO_URL);

    try {
        await client.connect();
        const db = client.db(DB_NAME);

        // Set up all 4 collections 
        await populateSheltersAndPets(db);
        await populateUsers(db);
        await populateApplications(db);
    } catch (err) {
        console.error('Error populating collections:', err);
    } finally {
        // Make sure that we close the database connection
        await client.close();
    }
}

main();
