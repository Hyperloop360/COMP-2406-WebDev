// Application page. The pet info and thank-you message are rendered by the server (apply.pug);
// this script enables the submit button and sends the application to the server.
const form = document.getElementById("applyForm");
const petId = form.dataset.petId;
const shelterId = form.dataset.shelterId;
const careBox = document.getElementById("careAgg");
const guarBox = document.getElementById("guarAgg");
const submitBtn = document.getElementById("submitBtn");
const submitError = document.getElementById("submitError");

// Submit is only enabled when both checkboxes are ticked
function updateSubmit() {
    submitBtn.disabled = !(careBox.checked && guarBox.checked);
}
careBox.addEventListener("change", updateSubmit);
guarBox.addEventListener("change", updateSubmit);
updateSubmit();

// Gather everything entered in the form into one object to send to the server
function buildApplication() {
    return {
        petId: petId,
        shelterId: shelterId,
        name: document.getElementById("name").value,
        email: document.getElementById("email").value,
        phone: document.getElementById("phone").value,
        address: document.getElementById("address").value,
        residents: document.getElementById("resNum").value,
        currentPets: document.getElementById("ownedPets").value,
        experience: document.getElementById("pastExp").value,
        location: document.getElementById("liveArea").value,
        donation: document.getElementById("support").value
    };
}

// Swap the form for the (already rendered) thank-you message
function showThankYou() {
    document.getElementById("thanks").hidden = false;
    form.remove();
}

// POST the application to the server; only thank the user once the server has accepted it
submitBtn.addEventListener("click", () => {
    if (!form.reportValidity()) return; // check required fields first
    submitError.textContent = "";
    submitBtn.disabled = true;          // prevent double submissions while waiting

    fetch("/submit-application", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildApplication())
    })
        .then(response => {
            if (!response.ok) throw new Error(`Server responded with ${response.status}`);
            return response.json();
        })
        .then(() => showThankYou())
        .catch(() => {
            submitError.textContent = "Sorry, your application could not be submitted. Please try again.";
            updateSubmit();
        });
});
