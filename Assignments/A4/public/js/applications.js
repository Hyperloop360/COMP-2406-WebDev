// Applications page (administrative view). The table, status drop-downs, View buttons and the empty
// details area are rendered by the server (applications.pug). This script only:
//  - changes an application's status       (PUT /admin/applications-update)
//  - fills in / toggles the details area   (GET /admin/applications-details and GET /shelters/pets)

const messageBox = document.getElementById("message");
const detailsSection = document.getElementById("applicationDetails");
const detailsGrid = document.getElementById("detailsGrid");
const detailsMessage = document.getElementById("detailsMessage");
const detailsPetImage = document.getElementById("detailsPetImage");

let selectedApplicationId = null;   // id whose details are showing (null = none)
let detailsRequestCount = 0;        // lets us ignore responses that arrive after the user moved on

// ---------- Small helpers ----------

// Show (or clear, with "") a message above the table
function showMessage(text) {
    messageBox.textContent = text;
}

// fetch() only rejects on network failures, so turn HTTP errors (like 404) into rejections too
function checkResponse(response) {
    if (!response.ok) throw new Error(`Server responded with ${response.status}`);
    return response.json();
}

// CSS class that colours things according to a status, e.g. "status-pending"
function statusClass(status) {
    return "status-" + status.toLowerCase();
}

// Put a value into the element of the details area marked data-field="name" ("-" when empty)
function setField(name, value) {
    const element = detailsSection.querySelector(`[data-field="${name}"]`);
    element.textContent = (value === undefined || value === null || value === "") ? "-" : value;
}

// The status badge in the details area always matches the status drop-down in the table
function showBadgeStatus(status) {
    setField("status", status);
    detailsSection.querySelector('[data-field="status"]').className = "status-badge " + statusClass(status);
}

// ---------- Changing a status ----------

// Send the new status to the server. If that fails, put the drop-down back the way it was.
function updateStatus(select) {
    const applicationId = select.dataset.id;
    const newStatus = select.value;
    const oldStatus = select.dataset.status;   // last status the server accepted
    showMessage("");

    fetch("/admin/applications-update", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: applicationId, status: newStatus })
    })
        .then(checkResponse)
        .then(() => {
            select.dataset.status = newStatus;
            select.className = "status-select " + statusClass(newStatus);
            if (selectedApplicationId === applicationId) showBadgeStatus(newStatus);
        })
        .catch(() => {
            select.value = oldStatus;
            showMessage(`Sorry, the status of ${applicationId} could not be updated.`);
        });
}

// ---------- Application details (View buttons) ----------

// Hide the details and un-highlight every View button
function clearDetails() {
    detailsRequestCount++;          // any request still in flight is now out of date
    selectedApplicationId = null;
    detailsSection.hidden = true;
    detailsGrid.hidden = true;
    document.querySelectorAll(".view-button").forEach(btn => btn.classList.remove("active"));
}

// Toggle the details of one application: clicking the selected one hides it, clicking
// another one switches to it (only one can be showing at a time).
async function toggleDetails(button) {
    const applicationId = button.dataset.id;
    const row = button.closest("tr");
    const alreadySelected = (selectedApplicationId === applicationId);
    clearDetails();
    if (alreadySelected) return;

    selectedApplicationId = applicationId;
    button.classList.add("active");
    document.getElementById("detailsId").textContent = applicationId;
    detailsMessage.textContent = "Loading details...";
    detailsMessage.className = "details-message";
    detailsSection.hidden = false;

    const requestNumber = detailsRequestCount;
    try {
        // Ask for the application details first, then the pet it is for
        const details = await checkResponse(
            await fetch(`/admin/applications-details?id=${encodeURIComponent(applicationId)}`));
        const pet = await fetchPet(details);

        // The user may have toggled something else while we were waiting
        if (requestNumber !== detailsRequestCount) return;

        fillDetails(details, pet, row);
    } catch (err) {
        if (requestNumber !== detailsRequestCount) return;
        detailsMessage.textContent = "Sorry, the application details could not be loaded.";
        detailsMessage.className = "details-message error-message";
    }
}

// The pet an application is for. If it has been removed since, use the pet details saved with the application.
async function fetchPet(details) {
    const response = await fetch(`/shelters/pets?petId=${encodeURIComponent(details.petId)}`);
    if (response.status === 404)
        return { name: details.petName, type: details.petType, breed: details.petBreed, image: "images/unknownPet.jpg" };
    return checkResponse(response);
}

// Fill the (server-rendered) details elements with the application, pet and applicant information
function fillDetails(details, pet, row) {
    detailsMessage.textContent = "";
    const currentStatus = row.querySelector(".status-select").value;

    setField("applicationId", details._id);
    setField("dateSubmitted", row.cells[0].textContent);   // same formatting as the table
    showBadgeStatus(currentStatus);
    setField("petId", details.petId);
    setField("shelterId", details.shelterId);
    setField("user", details.user);

    setField("petName", pet.name);
    setField("petType", pet.type);
    setField("petBreed", pet.breed);
    setField("petAge", pet.age === undefined ? "" : pet.age + (pet.age === 1 ? " year" : " years"));
    setField("petDays", pet.daysAtShelter);
    detailsPetImage.src = "/" + pet.image;
    detailsPetImage.alt = pet.name;

    ["name", "email", "phone", "address", "residents", "currentPets", "experience", "location"]
        .forEach(field => setField(field, details[field]));

    detailsGrid.hidden = false;
}

// ---------- Wire up the server-rendered controls ----------
document.querySelectorAll(".status-select").forEach(select =>
    select.addEventListener("change", () => updateStatus(select)));
document.querySelectorAll(".view-button").forEach(button =>
    button.addEventListener("click", () => toggleDetails(button)));
