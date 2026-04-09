/**
 * frontend/js/ui.js — Shared UI utilities
 * Toast, helpers
 */

const Toast = (() => {
  const ICONS = { success:'✅', error:'❌', info:'ℹ️', warn:'⚠️' };

  function show(message, title, type = 'info', duration = 4000) {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }

    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `
      <span class="toast-icon">${ICONS[type] || ICONS.info}</span>
      <div class="toast-text">
        ${title ? `<div class="toast-title">${title}</div>` : ''}
        <div class="toast-msg">${message}</div>
      </div>
      <button class="toast-close" onclick="this.closest('.toast').remove()">×</button>
    `;

    container.appendChild(t);

    if (duration > 0) {
      setTimeout(() => {
        t.classList.add('out');
        setTimeout(() => t.remove(), 250);
      }, duration);
    }
    return t;
  }

  return {
    success: (msg, title='') => show(msg, title, 'success'),
    error:   (msg, title='') => show(msg, title, 'error'),
    info:    (msg, title='') => show(msg, title, 'info'),
    warn:    (msg, title='') => show(msg, title, 'warn'),
  };
})();

window.Toast = Toast;
