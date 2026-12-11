// Browse page. The shelter drop-down is rendered by the server (PUG) and nothing is requested when the
// page loads: a preselected shelter arrives as the injected initialShelter variable (see browse.pug).
// A shelter's pets are only requested from the server when the user picks a (different) shelter.
const shelterSelect = document.getElementById("location");
const typeButtons = document.getElementById("typeButtons");
const petsSection = document.getElementById("pets");
const messageBox = document.getElementById("message");
const buttons = typeButtons.querySelectorAll("button");

// The shelter whose full data (including pets) is currently displayed
let currentShelter = null;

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
    currentShelter = null;
    typeButtons.hidden = true;
    petsSection.innerHTML = "";
}

// Request ONE shelter's full data (with pets) from the server, replacing the previous shelter's data
function loadShelter(shelterId) {
    showMessage("");
    fetch(`/shelters?id=${encodeURIComponent(shelterId)}`)
        .then(checkResponse)
        .then(shelter => {
            // Ignore a late response if the user has already chosen a different shelter
            if (shelterSelect.value !== shelterId) return;
            showShelter(shelter);
        })
        .catch(() => {
            if (shelterSelect.value !== shelterId) return;
            clearShelter();
            showMessage("Sorry, that shelter's pets could not be loaded.");
        });
}

// Show buttons/pets for the shelter data received from the server
function showShelter(shelter) {
    currentShelter = shelter;
    typeButtons.hidden = false;
    // Disable buttons for which the shelter has no pets ("All" is always enabled)
    buttons.forEach(b => {
        const cat = b.dataset.category;
        b.disabled = cat !== "All" && !currentShelter.pets.some(p => getCategory(p.type) === cat);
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
    link.href = `/details?petId=${encodeURIComponent(pet.id)}&shelterId=${encodeURIComponent(currentShelter.id)}`;

    card.append(image, name, link);
    return card;
}

// Mark one button selected and display the matching pets
function selectCategory(category) {
    buttons.forEach(b => b.classList.toggle("selected", b.dataset.category === category));
    petsSection.innerHTML = "";
    currentShelter.pets
        .filter(p => category === "All" || getCategory(p.type) === category)
        .forEach(pet => petsSection.appendChild(makePetCard(pet)));
}

shelterSelect.addEventListener("change", () => {
    showMessage("");
    if (shelterSelect.value) loadShelter(shelterSelect.value);
    else clearShelter();
});
buttons.forEach(b => b.addEventListener("click", () => {
    if (!b.disabled) selectCategory(b.dataset.category);
}));

// Returning from a pet page: the server already injected the shelter that was selected
if (initialShelter) showShelter(initialShelter);
