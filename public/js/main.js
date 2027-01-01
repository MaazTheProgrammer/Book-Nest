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


// Mobile navbar toggle
const menuToggle = document.querySelector(".navbar-menu-toggle");
const navbar = document.querySelector(".navbar");

if (menuToggle && navbar) {

    menuToggle.addEventListener("click", () => {

        const isOpen = navbar.classList.toggle("navbar-open");

        menuToggle.setAttribute("aria-expanded", isOpen);

    });

    // Close menu after clicking a navigation link
    const navLinks = document.querySelectorAll(".navbar-links a");

    navLinks.forEach(link => {
        link.addEventListener("click", () => {
            navbar.classList.remove("navbar-open");
            menuToggle.setAttribute("aria-expanded", "false");
        });
    });

}


function toggleEditForm(bookId) {
    const form = document.getElementById(`edit-form-${bookId}`);

    if (form) {
        form.hidden = !form.hidden;
    }
}