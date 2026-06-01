// popup.js — GigSignal toolbar popup onboarding.
// Minimal front door: opens a Fiverr gig search in a new tab where the
// content-script panel (the workhorse) takes over. No scraping/deep logic here.

document.addEventListener("DOMContentLoaded", () => {
  const startBtn = document.getElementById("gs-start");
  const settingsLink = document.getElementById("gs-settings");

  startBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: "https://www.fiverr.com/search/gigs?query=" });
    window.close();
  });

  // Settings reserved for a future phase — no-op for now.
  settingsLink.addEventListener("click", (e) => e.preventDefault());
});
