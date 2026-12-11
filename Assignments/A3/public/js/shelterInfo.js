// Shelter editing page. The shelter (injected by the server as `shelter` / DEFAULT_IMAGE, see
// shelterInfo.pug) fills the shelter info and the table of pets; nothing is requested on page load.
const enc = encodeURIComponent;

// Shelter information fields
const shelterFields = {
    id: document.getElementById("shelterId"), name: document.getElementById("shelterName"),
    city: document.getElementById("shelterCity"), fee: document.getElementById("shelterFee")
};

// Pet details fields
const detailsSection = document.getElementById("petDetails");
const petFields = {
    id: document.getElementById("petId"), type: document.getElementById("petType"),
    name: document.getElementById("petName"), breed: document.getElementById("petBreed"),
    age: document.getElementById("petAge"), fee: document.getElementById("petFee"),
    health: document.getElementById("petHealth"), traits: document.getElementById("petTraits")
};
const petImage = document.getElementById("petImage");
const petImageName = document.getElementById("petImageName");
const petImageInput = document.getElementById("petImageInput");
const savePetBtn = document.getElementById("savePetBtn");
const petTable = document.getElementById("petTable");

let pets = shelter.pets;          // the pets currently listed
let selectedPetId = null;         // null while adding a new pet
let currentImagePath = DEFAULT_IMAGE;   // image path the pet being shown has on the server
let newImageFile = null;          // file chosen with "Choose New Image" (not yet sent to the server)

// ---------- Helpers ----------

// Read the error message a failed API response carries (falls back to the status code)
async function errorMessage(response) {
    const body = await response.json().catch(() => ({}));
    return body.error || `Server responded with ${response.status}`;
}

const baseName = path => path.split("/").pop();
const isBlank = text => text.trim() === "";

// ---------- Shelter information ----------

async function saveShelter() {
    const values = {
        id: shelterFields.id.value.trim(), name: shelterFields.name.value.trim(),
        city: shelterFields.city.value.trim(), fee: shelterFields.fee.value.trim()
    };
    if (!values.id) return alert("The shelter ID must not be blank.");
    if (!values.name) return alert("The shelter name must not be blank.");
    if (!values.city) return alert("The shelter city must not be blank.");
    if (!values.fee || !Number.isFinite(Number(values.fee)) || Number(values.fee) < 0)
        return alert("The processing fee must be a number (0 or more).");

    try {
        const response = await fetch(`/admin/shelters/${enc(shelter.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: values.id, name: values.name, city: values.city, processingFee: Number(values.fee) })
        });
        if (!response.ok) throw new Error(await errorMessage(response));
        const result = await response.json();
        alert("The shelter changes were saved.");
        // The id (and so the URL) may have changed
        window.location.href = `/admin/shelters/${enc(result.shelter.id)}`;
    } catch (err) {
        alert("The changes were rejected: " + err.message);
    }
}

// ---------- Pet details section ----------

// Show an image in the preview. A chosen local file gets a temporary URL, freed once it has loaded.
petImage.addEventListener("load", () => {
    if (petImage.src.startsWith("blob:")) URL.revokeObjectURL(petImage.src);
});

function showPetDetails(pet) {
    selectedPetId = pet ? pet.id : null;
    newImageFile = null;
    petImageInput.value = "";
    currentImagePath = pet ? pet.image : DEFAULT_IMAGE;

    // A pet with a legacy type (e.g. "Parrot") gets its own entry in the drop-down
    if (pet && ![...petFields.type.options].some(o => o.value === pet.type))
        petFields.type.add(new Option(pet.type, pet.type));

    petFields.id.value = pet ? pet.id : "";
    petFields.type.value = pet ? pet.type : petFields.type.options[0].value;
    petFields.name.value = pet ? pet.name : "";
    petFields.breed.value = pet ? pet.breed : "";
    petFields.age.value = pet ? pet.age : "";
    petFields.fee.value = pet ? pet.adoptionFee : "";
    petFields.health.value = pet ? pet.health : "";
    petFields.traits.value = pet ? pet.traits.join(", ") : "";
    petImage.src = "/" + currentImagePath;
    petImageName.value = baseName(currentImagePath);

    document.getElementById("petDetailsTitle").textContent = pet ? `Pet Details: ${pet.name}` : "New Pet";
    savePetBtn.textContent = pet ? "Save Changes" : "Add Pet";
    detailsSection.hidden = false;
    highlightRow();
}

function hidePetDetails() {
    selectedPetId = null;
    newImageFile = null;
    detailsSection.hidden = true;
    highlightRow();
}

// Mark the table row of the pet being edited
function highlightRow() {
    petTable.querySelectorAll(".petRow").forEach(row =>
        row.classList.toggle("selected", row.dataset.id === selectedPetId));
}

// Preview a newly chosen image file
petImageInput.addEventListener("change", () => {
    const file = petImageInput.files[0];
    if (!file) return;
    newImageFile = file;
    petImage.src = URL.createObjectURL(file);
    petImageName.value = file.name;
});

// Returns the problems found with the entered pet data (blank fields etc.)
function findPetProblems() {
    const blank = [];
    const labels = { name: "name", breed: "breed", age: "age", fee: "adoption fee", health: "health", traits: "traits" };
    for (const key in labels) if (isBlank(petFields[key].value)) blank.push(labels[key]);
    if (blank.length > 0) return `Please fill in the following: ${blank.join(", ")}.`;

    if (!(Number(petFields.age.value) >= 0)) return "The age must be a number (0 or more).";
    if (!(Number(petFields.fee.value) >= 0)) return "The adoption fee must be a number (0 or more).";
    if (petFields.traits.value.split(",").every(isBlank)) return "Please enter at least one trait.";
    return null;
}

async function savePet() {
    const problem = findPetProblems();
    if (problem) return alert(problem);

    const isNew = selectedPetId === null;
    const data = {
        name: petFields.name.value.trim(), type: petFields.type.value, breed: petFields.breed.value.trim(),
        age: Number(petFields.age.value), adoptionFee: Number(petFields.fee.value),
        health: petFields.health.value.trim(), traits: petFields.traits.value.split(",").map(t => t.trim()).filter(t => t)
    };
    const url = `/admin/shelters/${enc(shelter.id)}/pets` + (isNew ? "" : `/${enc(selectedPetId)}`);

    // A new image is sent as multipart form data; otherwise plain JSON (with the existing image name)
    let options;
    if (newImageFile) {
        const formData = new FormData();
        Object.entries({ ...data, traits: data.traits.join(", ") }).forEach(([key, value]) => formData.append(key, value));
        formData.append("image", newImageFile);
        options = { method: isNew ? "POST" : "PUT", body: formData };     // Content-Type is set automatically
    } else {
        options = {
            method: isNew ? "POST" : "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...data, image: currentImagePath })
        };
    }

    savePetBtn.disabled = true;
    try {
        const response = await fetch(url, options);
        if (!response.ok) throw new Error(await errorMessage(response));
        const result = await response.json();

        if (isNew) {
            alert(`The pet "${result.pet.name}" was added successfully.`);
            window.location.reload();       // the table now lists the new pet; details are hidden again
            return;
        }
        alert("The pet's changes were saved.");
        updatePetInPage(result.pet);
    } catch (err) {
        alert((isNew ? "The pet could not be added: " : "The changes were rejected: ") + err.message);
    }
    savePetBtn.disabled = false;
}

// Update the stored pet, its table row and the details after a successful save
function updatePetInPage(updatedPet) {
    const index = pets.findIndex(p => p.id === updatedPet.id);
    pets[index] = updatedPet;
    const row = petTable.querySelector(`.petRow[data-id="${CSS.escape(updatedPet.id)}"]`);
    row.querySelector(".c-name").textContent = updatedPet.name;
    row.querySelector(".c-type").textContent = updatedPet.type;
    row.querySelector(".c-fee").textContent = "$" + updatedPet.adoptionFee;
    row.querySelector(".c-days").textContent = updatedPet.daysAtShelter;
    showPetDetails(updatedPet);
}

async function removePet(button) {
    const pet = pets.find(p => p.id === button.dataset.id);
    if (!confirm(`Are you sure you want to delete ${pet.name} (${pet.id})?`)) return;

    try {
        const response = await fetch(`/admin/shelters/${enc(shelter.id)}/pets/${enc(pet.id)}`, { method: "DELETE" });
        if (!response.ok) throw new Error(await errorMessage(response));
        alert(`${pet.name} was deleted.`);
    } catch (err) {
        alert("The pet could not be deleted: " + err.message);
        return;
    }
    window.location.reload();               // the list now shows the pet gone
}

// ---------- Wire up the controls ----------
document.getElementById("saveShelterBtn").addEventListener("click", saveShelter);
document.getElementById("newPetBtn").addEventListener("click", () => showPetDetails(null));
document.getElementById("chooseImageBtn").addEventListener("click", () => petImageInput.click());
savePetBtn.addEventListener("click", savePet);
document.getElementById("cancelPetBtn").addEventListener("click", hidePetDetails);

petTable.querySelectorAll(".petRow").forEach(row => {
    row.addEventListener("click", () => showPetDetails(pets.find(p => p.id === row.dataset.id)));
});
petTable.querySelectorAll(".removePet").forEach(button => button.addEventListener("click", event => {
    event.stopPropagation();                // don't also select the row
    removePet(button);
}));
