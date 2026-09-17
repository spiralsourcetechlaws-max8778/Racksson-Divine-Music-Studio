/**
 * Legacy visualizer stub — forwards to OrriphaelVisual if present.
 * Kept for backwards compatibility with older base.html references.
 */
(function () {
  'use strict';
  window.initVisualizer = function (canvasId) {
    if (window.OrriphaelVisual) {
      window.OrriphaelVisual.init(canvasId || 'orriVisual');
    } else {
      console.warn('[visualizer.js] OrriphaelVisual not loaded; skipping');
    }
  };
  // Auto-init if a canvas with the legacy id exists
  document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('visualizer') || document.getElementById('vizCanvas')) {
      window.initVisualizer('visualizer');
    }
  });
})();
