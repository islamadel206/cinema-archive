(() => {
  if (window.__cinemaRecommendationContextBridge) return;
  window.__cinemaRecommendationContextBridge = true;

  function makeContextBox(reason) {
    const box = document.createElement("aside");
    box.className = "recommendation-context-bridge";
    box.setAttribute("aria-label", "تفاصيل التشابه");

    const heading = document.createElement("strong");
    heading.className = "recommendation-context-bridge-heading";
    heading.textContent = "تفاصيل التشابه";

    const text = document.createElement("p");
    text.className = "recommendation-context-bridge-text";
    text.textContent = reason;

    box.append(heading, text);
    return box;
  }

  function placeContext(reason, attempt) {
    const dialog = document.querySelector("dialog.synopsis-dialog");
    const story = dialog && dialog.querySelector(".synopsis-story");
    if (!story) {
      if (attempt < 40) setTimeout(() => placeContext(reason, attempt + 1), 50);
      return;
    }
    story.querySelectorAll(".recommendation-context-bridge").forEach(node => node.remove());
    story.append(makeContextBox(reason));
  }

  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    const button = target && target.closest("button.story-action");
    if (!button) return;

    const card = button.closest(".poster-card");
    const reason = card?.querySelector(".poster-similarity p")?.textContent?.trim() || "";
    document.querySelectorAll(".recommendation-context-bridge").forEach(node => node.remove());
    if (!reason) return;

    // Svelte opens and mounts the story dialog as the click bubbles.
    setTimeout(() => placeContext(reason, 0), 0);
  }, true);
})();