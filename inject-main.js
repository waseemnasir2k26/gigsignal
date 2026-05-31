// Runs in MAIN world at document_start — masks bot fingerprints before any page script runs.
(function () {
  try {
    if (navigator.webdriver) {
      Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
    } else {
      Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
    }
  } catch (e) {}

  try {
    if (!navigator.languages || navigator.languages.length === 0) {
      Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'], configurable: true });
    }
  } catch (e) {}

  try {
    if (navigator.plugins && navigator.plugins.length === 0) {
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: '' },
          { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: '' }
        ],
        configurable: true
      });
    }
  } catch (e) {}

  try {
    if (window.chrome && !window.chrome.runtime) {
      window.chrome.runtime = {};
    }
  } catch (e) {}
})();
