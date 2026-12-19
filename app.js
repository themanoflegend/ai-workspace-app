const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");

mobileMenu.addEventListener("click", () => {
    sidebar.classList.toggle("open");
});

const pageTitle = document.getElementById("pageTitle");
const pageContent = document.getElementById("pageContent");

function openPage(page) {

    document.querySelectorAll(".menu-item").forEach(item => {
        item.classList.toggle(
            "active",
            item.dataset.page === page
        );
    });

    const titles = {
        dashboard: "Dashboard",
        chat: "AI Chat",
        projects: "Developer Workspace",
        analyst: "Data Analyst",
        documents: "Documents",
        history: "History",
        settings: "Settings"
    };

    pageTitle.textContent = titles[page] || "Dashboard";

    if (page === "dashboard") {
        location.reload();
        return;
    }

    pageContent.innerHTML = `
        <div class="welcome">
            <div class="welcome-label">AI WORKSPACE MODULE</div>
            <h1>${titles[page]}</h1>
            <p>Module ini sedang dalam tahap pengembangan.</p>
        </div>
    `;

    sidebar.classList.remove("open");
}

document.querySelectorAll("[data-page]").forEach(item => {
    item.addEventListener("click", () => {
        openPage(item.dataset.page);
    });
});
