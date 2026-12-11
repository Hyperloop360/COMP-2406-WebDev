// Browse page. The shelter drop-down is rendered by the server (PUG), with a shelter preselected when
// returning from a pet page. Shelters only know the ids of their pets, so the pets of the selected shelter
// are requested from the server (GET /shelters/:sID/pets) whenever a shelter is chosen or preselected.
const shelterSelect = document.getElementById("location");
const typeButtons = document.getElementById("typeButtons");
const petsSection = document.getElementById("pets");
const messageBox = document.getElementById("message");
const buttons = typeButtons.querySelectorAll("button");

// The pets of the shelter that is currently displayed (and that shelter's id)
let currentPets = [];
let currentShelterId = null;

// Maps a pet's type to one of the button categories
function getCategory(type) {
    if (type === "Cat") return "Cats";
    if (type === "Dog") return "Dogs";
    if (type === "Bird" || type === "Parrot") return "Birds";
    if (type === "Reptile") return "Reptiles";
    return "Other";
}

// Show (or clear, with "") an error message under the drop-down
function showMessage(text) {
    messageBox.textContent = text;
}

// fetch() only rejects on network failures, so turn HTTP errors (like 404) into rejections too
function checkResponse(response) {
    if (!response.ok) throw new Error(`Server responded with ${response.status}`);
    return response.json();
}

// Hide the buttons and pets (no shelter selected)
function clearShelter() {
    currentPets = [];
    currentShelterId = null;
    typeButtons.hidden = true;
    petsSection.innerHTML = "";
}

// Request the pets of ONE shelter from the server, replacing the previous shelter's pets
function loadPets(shelterId) {
    showMessage("");
    fetch(`/shelters/${encodeURIComponent(shelterId)}/pets`)
        .then(checkResponse)
        .then(pets => {
            // Ignore a late response if the user has already chosen a different shelter
            if (shelterSelect.value !== shelterId) return;
            showPets(shelterId, pets);
        })
        .catch(() => {
            if (shelterSelect.value !== shelterId) return;
            clearShelter();
            showMessage("Sorry, that shelter's pets could not be loaded.");
        });
}

// Show buttons/pets for the pets received from the server
function showPets(shelterId, pets) {
    currentShelterId = shelterId;
    currentPets = pets;
    typeButtons.hidden = false;
    // Disable buttons for which the shelter has no pets ("All" is always enabled)
    buttons.forEach(b => {
        const cat = b.dataset.category;
        b.disabled = cat !== "All" && !currentPets.some(p => getCategory(p.type) === cat);
    });
    selectCategory("All");
}

// Build the card for one pet (textContent keeps admin-entered names from being treated as HTML)
function makePetCard(pet) {
    const card = document.createElement("div");
    card.className = "petCard";

    const image = document.createElement("img");
    image.src = "/" + pet.image;
    image.alt = pet.name;

    const name = document.createElement("h3");
    name.textContent = pet.name;

    const link = document.createElement("a");
    link.className = "button";
    link.textContent = "View Details";
    link.href = `/details?petId=${encodeURIComponent(pet._id)}&shelterId=${encodeURIComponent(currentShelterId)}`;

    card.append(image, name, link);
    return card;
}

// Mark one button selected and display the matching pets
function selectCategory(category) {
    buttons.forEach(b => b.classList.toggle("selected", b.dataset.category === category));
    petsSection.innerHTML = "";
    currentPets
        .filter(p => category === "All" || getCategory(p.type) === category)
        .forEach(pet => petsSection.appendChild(makePetCard(pet)));
}

shelterSelect.addEventListener("change", () => {
    showMessage("");
    if (shelterSelect.value) loadPets(shelterSelect.value);
    else clearShelter();
});
buttons.forEach(b => b.addEventListener("click", () => {
    if (!b.disabled) selectCategory(b.dataset.category);
}));

// Returning from a pet page: the server preselected the shelter, so get its pets now
if (shelterSelect.value) loadPets(shelterSelect.value);
