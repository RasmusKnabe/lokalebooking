// Lokalebooking EK Firskovvej
// Vanilla JS, intet framework og ingen tredjepartsscripts (se Sustainable UX Canvas: Invisible Design).

const dialog = document.getElementById("release-dialog");
const statusRegion = document.getElementById("status-region");
let trigger = null; // knappen der åbnede dialogen, så fokus kan sendes tilbage

// Vis en statusbesked, som skærmlæsere læser op uden at flytte fokus
function announce(html) {
  statusRegion.innerHTML = `<div class="notice notice-success">${html}</div>`;
}

// Frigiv-knapper findes flere steder (P1, P2, P3): alle åbner samme dialog
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-release]");
  if (!button || !dialog) return;

  trigger = button;
  dialog.dataset.room = button.dataset.room;
  dialog.querySelector("#release-title").textContent = `Frigiv lokale ${button.dataset.room}?`;
  dialog.querySelector("#release-time").textContent = button.dataset.time;
  dialog.showModal(); // native: fokusfælde, Esc lukker, baggrund bliver inaktiv
});

// returnValue er "release", "keep" eller "" (Esc)
dialog?.addEventListener("close", () => {
  if (dialog.returnValue === "release") {
    const room = dialog.dataset.room;
    announce(`<h3>Lokale ${room} er frigivet</h3><p>Det kan nu bookes af andre.</p>`);
    trigger?.setAttribute("disabled", "");
    statusRegion.setAttribute("tabindex", "-1");
    statusRegion.focus(); // knappen er nu deaktiveret, så fokus går til beskeden
  } else {
    trigger?.focus(); // Esc eller "Behold booking": tilbage hvor brugeren var
  }
  dialog.returnValue = "";
});
