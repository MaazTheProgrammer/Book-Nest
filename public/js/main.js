document.addEventListener("DOMContentLoaded", () => {

    // Edit and Cancel buttons
    const editButtons = document.querySelectorAll(".edit-btn");

    editButtons.forEach(button => {
        button.addEventListener("click", () => {
            const bookId = button.dataset.bookId;
            toggleEditForm(bookId);
        });
    });

    // Delete confirmation
    const deleteForms = document.querySelectorAll(".delete-form");

    deleteForms.forEach(form => {
        form.addEventListener("submit", (event) => {
            const confirmed = confirm(
                "Are you sure you want to delete this book?"
            );

            if (!confirmed) {
                event.preventDefault();
            }
        });
    });

});

function toggleEditForm(bookId) {
    const form = document.getElementById(`edit-form-${bookId}`);

    if (form) {
        form.hidden = !form.hidden;
    }
}