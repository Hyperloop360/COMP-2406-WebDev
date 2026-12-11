// Users admin page: remove a user (DELETE /admin/users/:uID). The list itself is rendered by the server
// (users.pug), so nothing is requested on page load.
const userList = document.getElementById("userList");
const noUsersMessage = document.getElementById("noUsers");

// Read the error message a failed API response carries (falls back to the status code)
async function errorMessage(response) {
    const body = await response.json().catch(() => ({}));
    return body.error || `Server responded with ${response.status}`;
}

async function removeUser(button) {
    const { id, name } = button.dataset;
    if (!confirm(`Are you sure you want to delete the user "${name}"?`)) return;

    button.disabled = true;
    try {
        const response = await fetch(`/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!response.ok) throw new Error(await errorMessage(response));
    } catch (err) {
        alert(`The user "${name}" could not be deleted: ${err.message}`);
        button.disabled = false;
        return;
    }
    alert(`The user "${name}" was deleted.`);

    // Update the page immediately: the user is no longer in the list
    button.closest("li").remove();
    noUsersMessage.hidden = userList.children.length > 0;
}

userList.querySelectorAll(".removeUser").forEach(button =>
    button.addEventListener("click", () => removeUser(button)));
