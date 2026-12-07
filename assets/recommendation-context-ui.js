(() => {
  if (window.__cinemaRecommendationContextBridge) return;
  window.__cinemaRecommendationContextBridge = true;

  function removePreviousContext() {
    document.querySelectorAll(".recommendation-context-bridge").forEach(node => node.remove());
  }

  function makeContextBox(reference, reason) {
    const box = document.createElement("aside");
    box.className = "recommendation-context-bridge";
    box.setAttribute("aria-label", "تفاصيل تشابه الترشيح");

    const heading = document.createElement("div");
    heading.className = "recommendation-context-bridge-heading";
    heading.textContent = "تفاصيل التشابه";
    box.append(heading);

    const referenceRow = document.createElement("div");
    referenceRow.className = "recommendation-context-bridge-row";
    const referenceLabel = document.createElement("span");
    referenceLabel.textContent = "مرجع التشابه";
    const referenceValue = document.createElement("strong");
    referenceValue.textContent = reference;
    referenceRow.append(referenceLabel, referenceValue);
    box.append(referenceRow);

    if (reason) {
      const reasonRow = document.createElement("div");
      reasonRow.className = "recommendation-context-bridge-row";
      const reasonLabel = document.createElement("span");
      reasonLabel.textContent = "سبب التشابه";
      const reasonValue = document.createElement("p");
      reasonValue.textContent = reason;
      reasonRow.append(reasonLabel, reasonValue);
      box.append(reasonRow);
    }
    return box;
  }

  function placeContext(reference, reason, attempt) {
    const dialog = document.querySelector("dialog.synopsis-dialog");
    const story = dialog && dialog.querySelector(".synopsis-story");
    if (!story) {
      if (attempt < 40) setTimeout(() => placeContext(reference, reason, attempt + 1), 50);
      return;
    }
    story.querySelectorAll(".recommendation-context-bridge").forEach(node => node.remove());
    story.append(makeContextBox(reference, reason));
  }

  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    const button = target && target.closest("button.story-action");
    if (!button) return;

    const card = button.closest(".poster-card");
    const referenceText = card?.querySelector(".poster-reference")?.textContent || "";
    const reason = card?.querySelector(".poster-similarity p")?.textContent?.trim() || "";
    removePreviousContext();

    const reference = referenceText.replace(/^.*?مرجع التشابه\s*:\s*/u, "").trim();
    if (!reference) return;

    // Svelte opens and mounts the story dialog as the click bubbles.
    setTimeout(() => placeContext(reference, reason, 0), 0);
  }, true);
})();