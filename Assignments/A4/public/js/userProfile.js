// Profile page: sends the username and password to the server (PUT /users/:uID).
// The form and the table of applications are rendered by the server (userProfile.pug).
const userId = document.querySelector("[data-user-id]").dataset.userId;
const usernameInput = document.getElementById("profileUsername");
const passwordInput = document.getElementById("profilePassword");
const confirmInput = document.getElementById("profileConfirm");
const saveButton = document.getElementById("saveProfileBtn");

// Read the error message a failed API response carries (falls back to the status code)
async function errorMessage(response) {
    const body = await response.json().catch(() => ({}));
    return body.error || `Server responded with ${response.status}`;
}

async function saveProfile() {
    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    // Nothing is sent unless every field has a value and the two passwords match
    if (!username || !password || !confirmInput.value)
        return alert("Please enter a username, a password and the password again to confirm it.");
    if (password !== confirmInput.value)
        return alert("The password and the confirm password do not match.");

    saveButton.disabled = true;
    try {
        const response = await fetch(`/users/${encodeURIComponent(userId)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: username, password: password })
        });
        if (!response.ok) throw new Error(await errorMessage(response));
        alert("Your changes were saved successfully.");
        window.location.reload();       // so the name in the navigation bar is up to date
    } catch (err) {
        alert("The changes could not be saved: " + err.message);
        saveButton.disabled = false;
    }
}

saveButton.addEventListener("click", saveProfile);
