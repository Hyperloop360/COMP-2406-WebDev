// Shelters admin page: add a shelter (POST /admin/shelters) or remove one (DELETE /admin/shelters/:sID).
// The list itself is rendered by the server (shelters.pug), so nothing is requested on page load.
const nameInput = document.getElementById("newName");
const cityInput = document.getElementById("newCity");
const feeInput = document.getElementById("newFee");
const addButton = document.getElementById("addShelterBtn");

// Read the error message a failed API response carries (falls back to the status code)
async function errorMessage(response) {
    const body = await response.json().catch(() => ({}));
    return body.error || `Server responded with ${response.status}`;
}

async function addShelter() {
    const name = nameInput.value.trim();
    const city = cityInput.value.trim();
    const fee = feeInput.value.trim();

    if (!name) return alert("The shelter name must not be blank.");
    if (!city) return alert("The shelter city must not be blank.");
    if (!fee) return alert("The processing fee must not be blank.");
    if (!Number.isFinite(Number(fee)) || Number(fee) < 0)
        return alert("The processing fee must be a number (0 or more).");

    addButton.disabled = true;
    try {
        const response = await fetch("/admin/shelters", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: name, city: city, processingFee: Number(fee) })
        });
        if (!response.ok) throw new Error(await errorMessage(response));
        alert(`The shelter "${name}" was added successfully.`);
        window.location.reload();       // show the new shelter in the list
    } catch (err) {
        alert("The shelter could not be added: " + err.message);
        addButton.disabled = false;
    }
}

async function removeShelter(button) {
    const { id, name } = button.dataset;
    if (!confirm(`Are you sure you want to delete "${name}" and all of its pets?`)) return;

    try {
        const response = await fetch(`/admin/shelters/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!response.ok) throw new Error(await errorMessage(response));
        alert(`The shelter "${name}" was deleted.`);
    } catch (err) {
        alert("The shelter could not be deleted: " + err.message);
        return;
    }
    window.location.reload();           // the list now shows the shelter gone
}

addButton.addEventListener("click", addShelter);
document.querySelectorAll(".removeShelter").forEach(button =>
    button.addEventListener("click", () => removeShelter(button)));
