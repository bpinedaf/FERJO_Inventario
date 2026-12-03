// ====== auth.js (control total de acceso) ======
const AUTH = { token: null, profile: null, roles: [] };

// --- Helpers base ---
function apiBase(){ 
  const el = document.getElementById('apiUrl');
  const v  = (el && el.value) || (window.CONFIG && window.CONFIG.API) || '';
  return (v || '').replace(/\/+$/,'');
}

function getToken(){
  return AUTH.token || sessionStorage.getItem('FERJO_ID_TOKEN') || '';
}

function jwtPayload_(token){
  try{
    const b64 = token.split('.')[1];
    const json = atob(b64.replace(/-/g,'+').replace(/_/g,'/'));
    return JSON.parse(json);
  }catch{ return null; }
}

function tokenExpiringSoon_(token, skewSeconds = 300){ // 5 min
  const p = jwtPayload_(token);
  if (!p || !p.exp) return true;
  const now = Math.floor(Date.now()/1000);
  return (p.exp - now) < skewSeconds;
}

function hasRole(required){
  if (!Array.isArray(required)) {
    required = (required||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  }
  if (AUTH.roles.includes('admin')) return true;
  return required.some(r => AUTH.roles.includes(r));
}

function applyRoleVisibility(){
  document.querySelectorAll('[data-roles]').forEach(el=>{
    const req = el.getAttribute('data-roles') || '';
    el.style.display = hasRole(req) ? '' : 'none';
  });
}

// Mostrar/Ocultar el contenido protegido
function showProtectedUI(show){
  const main = document.getElementById('appMain');
  if (main) main.style.display = show ? '' : 'none';
  if (!show){
    // limpiar estados activos por higiene visual
    document.querySelectorAll('.tab.active').forEach(t=>t.classList.remove('active'));
    document.querySelectorAll('.panel.active').forEach(p=>p.classList.remove('active'));
  }
}

let _refreshPromise = null;

function refreshIdTokenSilently_(){
  if (_refreshPromise) return _refreshPromise;
  if (!window.google || !google.accounts || !google.accounts.id) {
    return Promise.reject(new Error('GIS no cargado'));
  }
  const attempt = new Promise((resolve, reject) => {
    const before = sessionStorage.getItem('FERJO_ID_TOKEN') || '';
    let settled = false;
    const finish = (err, token) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      err ? reject(err) : resolve(token);
    };
    // Google/FedCM no siempre invoca el callback de prompt.
    const deadline = setTimeout(() => finish(new Error('La sesión no pudo renovarse a tiempo')), 10000);
    try {
      google.accounts.id.prompt((notification) => {
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          return finish(new Error('No se pudo refrescar en silencio'));
        }
        setTimeout(() => {
          const after = sessionStorage.getItem('FERJO_ID_TOKEN') || '';
          if (after && after !== before) return finish(null, after);
          if (after && !tokenExpiringSoon_(after, 300)) return finish(null, after);
          finish(new Error('Refresh no retornó token nuevo'));
        }, 900);
      });
    } catch (err) { finish(err); }
  });
  _refreshPromise = attempt;
  const release = () => { if (_refreshPromise === attempt) _refreshPromise = null; };
  attempt.then(release, release);
  return attempt;
}


async function ensureFreshToken_(){
  const t = getToken();
  if (t && !tokenExpiringSoon_(t, 300)) return t; // aún sirve

  // intenta refresh silencioso
  try{
    const nt = await refreshIdTokenSilently_();
    return nt;
  }catch{
    // Si no se pudo refrescar, devolvemos el actual (backend probablemente dirá no autorizado)
    return t || '';
  }
}

// ---- VALIDAR TOKEN EN BACKEND ----
async function validateTokenAndLoadProfile(idToken){
  const url = `${apiBase()}/exec?path=me&token=${encodeURIComponent(idToken)}`;
  const res = await fetch(url);
  let data; 
  try { data = await res.json(); } catch { data = { ok:false, raw: await res.text() }; }

  if (!data || !data.ok){
    const msg = (data && data.error) ? data.error : 'Respuesta inválida de /me';
    throw new Error(msg);
  }

  AUTH.profile = data.email;
  AUTH.roles   = data.roles || [];

  const who = document.getElementById('whoami');
  if (who) who.textContent = `${data.email} · [${AUTH.roles.join(', ')}]`;

  const si = document.getElementById('signedIn');
  const so = document.getElementById('signedOut');
  if (si) si.style.display = '';
  if (so) so.style.display = 'none';

  applyRoleVisibility();
  showProtectedUI(true); // <- mostrar contenido protegido al validar
  // Activar el tab inicial según roles (dashboard si es admin)
  if (window.activarTabInicial) {
    activarTabInicial(AUTH.roles);
  }
}

// ---- Callback de Google Identity Services ----
async function onCredentialResponse(resp){
  try{
    AUTH.token = resp && resp.credential ? resp.credential : null;
    if (!AUTH.token) throw new Error('Token vacío');
    sessionStorage.setItem('FERJO_ID_TOKEN', AUTH.token);

    await validateTokenAndLoadProfile(AUTH.token);
  }catch(err){
    console.error('[AUTH] Error onCredentialResponse:', err);
    logout(true);
    alert('Error: no autorizado o token inválido.\n\nDetalle: ' + (err && err.message ? err.message : String(err)));
  }
}

// ---- Cierre de sesión ----
function logout(silent=false){
  AUTH.token = null; AUTH.profile = null; AUTH.roles = [];
  sessionStorage.removeItem('FERJO_ID_TOKEN');

  const si = document.getElementById('signedIn');
  const so = document.getElementById('signedOut');
  if (si) si.style.display = 'none';
  if (so) so.style.display = '';

  applyRoleVisibility();
  showProtectedUI(false); // <- ocultar contenido protegido

  if (!silent) alert('Sesión cerrada.');
}

// ---- Inicialización segura ----
document.addEventListener('DOMContentLoaded', async ()=>{
  // Oculto por defecto hasta validar sesión
  showProtectedUI(false);

  const saved = sessionStorage.getItem('FERJO_ID_TOKEN');
  if (saved){
    try{
      if (tokenExpiringSoon_(saved, 300)) {
      AUTH.token = saved;
      await refreshIdTokenSilently_();
    }
    const t = getToken();
    await validateTokenAndLoadProfile(t);
    AUTH.token = t;
    }catch(err){
      console.warn('[AUTH] Token guardado inválido; se requiere login:', err);
      sessionStorage.removeItem('FERJO_ID_TOKEN');
      logout(true);
    }
  }

  const btn = document.getElementById('btnLogout');
  if (btn) btn.addEventListener('click', ()=> logout());
});

// ---- Exponer helpers necesarios en global ----
window.AUTH = AUTH;
window.onCredentialResponse = onCredentialResponse;
window.hasRole = hasRole;
window.applyRoleVisibility = applyRoleVisibility;
window.getToken = getToken;
window.showProtectedUI = showProtectedUI;
window.ensureFreshToken_ = ensureFreshToken_;
window.refreshIdTokenSilently_ = refreshIdTokenSilently_;


