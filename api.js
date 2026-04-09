/**
 * frontend/js/api.js — HTTP fetch wrapper
 */
const API = {
  get:  (url)         => fetch(url, { credentials: 'include' }),
  post: (url, body)   => fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body), credentials:'include' }),
  put:  (url, body)   => fetch(url, { method:'PUT',  headers:{'Content-Type':'application/json'}, body: JSON.stringify(body), credentials:'include' }),
  del:  (url)         => fetch(url, { method:'DELETE', credentials:'include' }),
};
window.API = API;
