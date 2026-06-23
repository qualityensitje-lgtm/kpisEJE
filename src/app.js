// ============================================================
// APP.JS — Tableau de Bord KPIs avec Firebase
// Auth (Email/Password) + Firestore (temps réel)
// ============================================================
import { initializeApp } from "firebase/app";
import {
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, onAuthStateChanged, updateProfile
} from "firebase/auth";
import {
  getFirestore, collection, doc, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, where, getDocs, writeBatch
} from "firebase/firestore";
import { firebaseConfig } from "./firebase-config.js";

// ── INIT FIREBASE ──────────────────────────────────────────
const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

// ── CONSTANTS ──────────────────────────────────────────────
const MOIS_ORDER = [
  'Septembre','Octobre','Novembre','Décembre',
  'Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août'
];

// ── STATE ──────────────────────────────────────────────────
let ALL_DATA       = {};   // { processName: [ rowObj, ... ] }
let currentProcess = null;
let currentKPI     = null;
let currentDbProc  = null;
let editingDocId   = null;
let editingProcess = null;
let chartType = null, chartStatut = null, chartMonthly = null;
let unsubscribeSnapshot = null; // Firestore real-time listener

// ── LOADING OVERLAY ────────────────────────────────────────
function showLoading(msg = 'Chargement...') {
  let ov = document.getElementById('loadingOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'loadingOverlay';
    ov.className = 'loading-overlay';
    ov.innerHTML = `<div class="loading-spinner">⏳</div><div class="loading-text" id="loadingText"></div>`;
    document.body.appendChild(ov);
  }
  document.getElementById('loadingText').textContent = msg;
  ov.style.display = 'flex';
}
function hideLoading() {
  const ov = document.getElementById('loadingOverlay');
  if (ov) ov.style.display = 'none';
}

// ── AUTH STATE LISTENER ────────────────────────────────────
onAuthStateChanged(auth, user => {
  if (user) {
    document.getElementById('userEmailDisplay').textContent  = user.email;
    document.getElementById('userEmailDisplay2').textContent = user.email;
    showPage('dashboard');
    startFirestoreListener();
  } else {
    stopFirestoreListener();
    showPage('login');
  }
});

// ── LOGIN / REGISTER ───────────────────────────────────────
window.handleLogin = async function () {
  const email = document.getElementById('loginEmail').value.trim();
  const pwd   = document.getElementById('loginPassword').value;
  const errEl = document.getElementById('loginError');
  errEl.style.display = 'none';
  if (!email || !pwd) { showLoginError('Veuillez remplir tous les champs.'); return; }

  document.getElementById('loginBtnText').textContent = 'Connexion...';
  document.getElementById('loginSpinner').style.display = 'inline';

  try {
    await signInWithEmailAndPassword(auth, email, pwd);
  } catch (e) {
    showLoginError(firebaseErrorMsg(e.code));
  } finally {
    document.getElementById('loginBtnText').textContent = 'Se connecter';
    document.getElementById('loginSpinner').style.display = 'none';
  }
};

window.handleRegister = async function () {
  const name  = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const pwd   = document.getElementById('regPassword').value;
  if (!email || !pwd) { showLoginError('Veuillez remplir tous les champs.'); return; }
  if (pwd.length < 6)  { showLoginError('Le mot de passe doit contenir au moins 6 caractères.'); return; }

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, pwd);
    if (name) await updateProfile(cred.user, { displayName: name });
  } catch (e) {
    showLoginError(firebaseErrorMsg(e.code));
  }
};

window.handleLogout = async function () {
  await signOut(auth);
};

window.showRegister = function () {
  const s = document.getElementById('registerSection');
  s.style.display = s.style.display === 'none' ? 'block' : 'none';
};

window.togglePwd = function () {
  const inp = document.getElementById('loginPassword');
  inp.type = inp.type === 'password' ? 'text' : 'password';
};

function showLoginError(msg) {
  const el = document.getElementById('loginError');
  el.textContent = msg;
  el.style.display = 'block';
}

function firebaseErrorMsg(code) {
  const msgs = {
    'auth/user-not-found':   'Aucun compte trouvé avec cet e-mail.',
    'auth/wrong-password':   'Mot de passe incorrect.',
    'auth/invalid-email':    'Adresse e-mail invalide.',
    'auth/email-already-in-use': 'Cet e-mail est déjà utilisé.',
    'auth/too-many-requests':'Trop de tentatives. Réessayez plus tard.',
    'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
  };
  return msgs[code] || 'Erreur : ' + code;
}

// ── FIRESTORE REAL-TIME LISTENER ───────────────────────────
function startFirestoreListener() {
  showLoading('Synchronisation des données...');
  setSyncIndicator('loading');

  unsubscribeSnapshot = onSnapshot(
    collection(db, 'kpi_rows'),
    snapshot => {
      // Rebuild ALL_DATA from Firestore docs
      const newData = {};
      snapshot.forEach(docSnap => {
        const row = { _docId: docSnap.id, ...docSnap.data() };
        const proc = row.process_name || 'Inconnu';
        if (!newData[proc]) newData[proc] = [];
        newData[proc].push(row);
      });

      // Sort rows inside each process by KPI_ID then Mois
      Object.keys(newData).forEach(proc => {
        newData[proc].sort((a, b) =>
          (a.KPI_ID || 0) - (b.KPI_ID || 0) ||
          MOIS_ORDER.indexOf(a.Mois || '') - MOIS_ORDER.indexOf(b.Mois || '')
        );
      });

      ALL_DATA = newData;
      const processes = Object.keys(ALL_DATA);

      if (!currentProcess || !ALL_DATA[currentProcess]) {
        currentProcess = processes[0] || null;
      }
      if (!currentDbProc || !ALL_DATA[currentDbProc]) {
        currentDbProc = processes[0] || null;
      }

      buildTabs();
      buildKpiChips();
      applyFilters();
      renderDbProcessTabs();
      renderDbTable();
      setSyncIndicator('ok');
      hideLoading();
    },
    error => {
      console.error('Firestore error:', error);
      setSyncIndicator('error');
      showToast('❌ Erreur de synchronisation', true);
      hideLoading();
    }
  );
}

function stopFirestoreListener() {
  if (unsubscribeSnapshot) { unsubscribeSnapshot(); unsubscribeSnapshot = null; }
}

function setSyncIndicator(state) {
  const icons = { ok: '🟢', loading: '🟡', error: '🔴' };
  const titles = { ok: 'Synchronisé', loading: 'Synchronisation...', error: 'Erreur de sync' };
  ['syncIndicator','syncIndicator2'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.textContent = icons[state]; el.title = titles[state]; }
  });
}

// ── PAGE ROUTING ───────────────────────────────────────────
window.showPage = function (page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  if (page === 'db') { renderDbProcessTabs(); renderDbTable(); }
};

// ── PROCESS TABS ───────────────────────────────────────────
function buildTabs() {
  const nav = document.getElementById('navTabs');
  if (!nav) return;
  nav.innerHTML = '';
  Object.keys(ALL_DATA).forEach(proc => {
    const btn = document.createElement('button');
    btn.className = 'nav-tab' + (proc === currentProcess ? ' active' : '');
    btn.textContent = proc;
    btn.onclick = () => selectProcess(proc);
    nav.appendChild(btn);
  });
}

function selectProcess(proc) {
  currentProcess = proc;
  currentKPI = null;
  document.getElementById('headerTitle').textContent = 'Tableau de Bord KPIs — ' + proc;
  document.querySelectorAll('.nav-tab').forEach((t, i) => {
    t.classList.toggle('active', Object.keys(ALL_DATA)[i] === proc);
  });
  resetFilters(false);
  buildKpiChips();
  applyFilters();
}

// ── KPI CHIPS ──────────────────────────────────────────────
function buildKpiChips() {
  const rows = ALL_DATA[currentProcess] || [];
  const kpis = [...new Set(rows.map(r => (r.Nom_KPI || '').trim()).filter(Boolean))];
  const container = document.getElementById('kpiChips');
  if (!container) return;
  container.innerHTML = '';

  const allChip = document.createElement('div');
  allChip.className = 'kpi-chip' + (currentKPI === null ? ' active' : '');
  allChip.textContent = 'Tous les KPIs';
  allChip.onclick = () => selectKPI(null);
  container.appendChild(allChip);

  kpis.forEach(kpi => {
    const chip = document.createElement('div');
    chip.className = 'kpi-chip' + (currentKPI === kpi ? ' active' : '');
    chip.textContent = kpi.length > 50 ? kpi.substring(0, 50) + '…' : kpi;
    chip.title = kpi;
    chip.onclick = () => selectKPI(kpi);
    container.appendChild(chip);
  });
}

function selectKPI(kpi) {
  currentKPI = kpi;
  buildKpiChips();
  applyFilters();
  updateKpiDetailPanel();
}

// ── KPI DETAIL PANEL ───────────────────────────────────────
function updateKpiDetailPanel() {
  const panel = document.getElementById('kpiDetailPanel');
  if (!currentKPI) { panel.style.display = 'none'; return; }

  const rows = (ALL_DATA[currentProcess] || []).filter(r => (r.Nom_KPI || '').trim() === currentKPI);
  if (!rows.length) { panel.style.display = 'none'; return; }

  panel.style.display = 'block';
  document.getElementById('kpiDetailName').textContent = currentKPI;
  document.getElementById('kpiDetailType').textContent = 'Type : ' + ((rows[0].Type_KPI || 'Non défini').trim());

  const vms = rows.map(r => parseFloat(r.Valeur_Mesurée) || 0);
  const vcs = rows.map(r => parseFloat(r.Valeur_Cible) || 0);
  const avgVM = vms.length ? (vms.reduce((a,b)=>a+b,0)/vms.length).toFixed(1) : 0;
  const avgVC = vcs.length ? (vcs.reduce((a,b)=>a+b,0)/vcs.length).toFixed(1) : 0;
  const pct = avgVC > 0 ? Math.round(avgVM / avgVC * 100) : 0;
  const latestStatut = normalizeStatut(rows[rows.length - 1]?.Statut_KPI || '');
  const latestRow = rows.find(r => r.Jours_restants !== null && r.Jours_restants !== undefined);
  const joursR = latestRow ? (latestRow.Jours_restants ?? '—') : '—';
  const pColor = pct >= 80 ? '#1AAB40' : pct >= 40 ? '#E66C37' : '#D64550';

  document.getElementById('kpiDetailRow').innerHTML = `
    <div class="kpi-detail-card">
      <div class="kdi-label">Valeur Mesurée (moy.)</div>
      <div class="kdi-value">${avgVM}</div>
    </div>
    <div class="kpi-detail-card">
      <div class="kdi-label">Valeur Cible (moy.)</div>
      <div class="kdi-value" style="color:#781e34">${avgVC}</div>
    </div>
    <div class="kpi-detail-card">
      <div class="kdi-label">Taux d'atteinte</div>
      <div class="kdi-value" style="color:${pColor}">${pct}%</div>
    </div>
    <div class="kpi-detail-card">
      <div class="kdi-label">Statut actuel</div>
      <div class="kdi-value" style="font-size:13px"><span class="badge ${getBadgeClass(latestStatut)}">${latestStatut || '—'}</span></div>
      <div class="kdi-sub">Jours restants : ${joursR}</div>
    </div>
  `;

  // Monthly chart
  const sorted = [...rows].sort((a,b) =>
    MOIS_ORDER.indexOf(a.Mois||'') - MOIS_ORDER.indexOf(b.Mois||'')
  );
  if (chartMonthly) chartMonthly.destroy();
  chartMonthly = new Chart(document.getElementById('chartMonthly').getContext('2d'), {
    type: 'line',
    data: {
      labels: sorted.map(r => r.Mois || ''),
      datasets: [
        { label: 'Valeur Mesurée', data: sorted.map(r => parseFloat(r.Valeur_Mesurée)||0),
          borderColor: '#118DFF', backgroundColor: 'rgba(17,141,255,0.1)',
          tension: 0.3, fill: true, pointRadius: 4, borderWidth: 2 },
        { label: 'Valeur Cible', data: sorted.map(r => parseFloat(r.Valeur_Cible)||0),
          borderColor: '#781e34', borderDash: [6,3], backgroundColor: 'transparent',
          tension: 0.3, fill: false, pointRadius: 3, borderWidth: 2 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position:'bottom', labels: { font:{ family:'Georgia',size:11 } } } },
      scales: {
        x: { ticks: { font:{ family:'Georgia',size:10 } } },
        y: { beginAtZero: true, ticks: { font:{ family:'Georgia' } } }
      }
    }
  });
}

// ── FILTERS ────────────────────────────────────────────────
window.applyFilters = function () {
  const trimestre = document.getElementById('filterTrimestre')?.value || '';
  const mois      = document.getElementById('filterMois')?.value || '';
  const priorite  = document.getElementById('filterPriorite')?.value || '';
  const statut    = document.getElementById('filterStatut')?.value || '';

  let rows = ALL_DATA[currentProcess] || [];
  if (currentKPI) rows = rows.filter(r => (r.Nom_KPI||'').trim() === currentKPI);

  const filtered = rows.filter(r => {
    if (trimestre && r.Trimestre !== trimestre) return false;
    if (mois && r.Mois !== mois) return false;
    if (priorite && (r.Priorité||'').trim().toLowerCase() !== priorite.toLowerCase()) return false;
    if (statut && normalizeStatut(r.Statut_KPI).toLowerCase() !== statut.toLowerCase()) return false;
    return true;
  });

  updateSummaryCards(filtered, rows);
  updateCharts(filtered);
  updateTimeCards(filtered);
  renderKpiTable(filtered);

  document.getElementById('tableTitle').textContent = currentKPI
    ? `Données du KPI : "${currentKPI.length > 60 ? currentKPI.substring(0,60)+'…' : currentKPI}"`
    : 'Détail de tous les KPIs';
};

window.resetFilters = function (reapply = true) {
  ['filterTrimestre','filterMois','filterPriorite','filterStatut']
    .forEach(id => { const el = document.getElementById(id); if(el) el.value=''; });
  if (reapply) applyFilters();
};

// ── SUMMARY CARDS ──────────────────────────────────────────
function updateSummaryCards(filtered, allRows) {
  const base = currentKPI ? filtered : allRows;
  const kpiNames = new Set(base.map(r => (r.Nom_KPI||'').trim()));
  document.getElementById('cardTotal').textContent    = kpiNames.size;
  document.getElementById('cardAtteints').textContent = filtered.filter(r => normalizeStatut(r.Statut_KPI) === 'Terminé').length;
  document.getElementById('cardEnCours').textContent  = filtered.filter(r => normalizeStatut(r.Statut_KPI) === 'En Cours').length;
}

// ── CHARTS ─────────────────────────────────────────────────
function updateCharts(filtered) {
  const typeCount = {};
  filtered.forEach(r => {
    const t = (r.Type_KPI || 'Non défini').trim();
    typeCount[t] = (typeCount[t]||0)+1;
  });

  if (chartType) chartType.destroy();
  chartType = new Chart(document.getElementById('chartType').getContext('2d'), {
    type: 'bar',
    data: {
      labels: Object.keys(typeCount),
      datasets: [{ label: 'KPIs', data: Object.values(typeCount),
        backgroundColor: ['#118DFF','#12239E','#E66C37','#6B007B','#E044A7','#744EC2','#D9B300','#D64550','#197278','#1AAB40'],
        borderRadius: 4 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { font:{ family:'Georgia',size:10 }, maxRotation: 30 } },
        y: { beginAtZero: true, ticks: { stepSize:1, font:{ family:'Georgia' } } }
      }
    }
  });

  const statCount = {};
  filtered.forEach(r => {
    const s = normalizeStatut(r.Statut_KPI) || 'Non défini';
    statCount[s] = (statCount[s]||0)+1;
  });
  const statColors = { 'Terminé':'#1AAB40','En Cours':'#E66C37','A Venir':'#118DFF','Non défini':'#888' };

  if (chartStatut) chartStatut.destroy();
  chartStatut = new Chart(document.getElementById('chartStatut').getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: Object.keys(statCount),
      datasets: [{ data: Object.values(statCount),
        backgroundColor: Object.keys(statCount).map(l => statColors[l]||'#888'),
        borderWidth: 2 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position:'bottom', labels:{ font:{ family:'Georgia',size:11 } } } }
    }
  });
}

// ── TIME CARDS ─────────────────────────────────────────────
function updateTimeCards(filtered) {
  const row = filtered.find(r => r.Jours_restants !== null && r.Jours_restants !== undefined);
  if (row) {
    document.getElementById('joursRestants').textContent  = row.Jours_restants ?? '—';
    document.getElementById('joursEcoules').textContent   = row['Jours_écoulés'] ?? '—';
    document.getElementById('statutTrimestre').textContent = row.Statut_Trimestre ?? '—';
    document.getElementById('trimestreLabel').textContent  = row.Trimestre ?? '';
  } else {
    ['joursRestants','joursEcoules','statutTrimestre'].forEach(id => {
      document.getElementById(id).textContent = '—';
    });
    document.getElementById('trimestreLabel').textContent = '';
  }
}

// ── KPI TABLE ──────────────────────────────────────────────
function renderKpiTable(filtered) {
  const tbody = document.getElementById('kpiTableBody');
  const sorted = [...filtered].sort((a,b) =>
    (a.KPI_ID||0)-(b.KPI_ID||0) ||
    MOIS_ORDER.indexOf(a.Mois||'') - MOIS_ORDER.indexOf(b.Mois||'')
  );
  tbody.innerHTML = '';
  sorted.forEach((row, i) => {
    const vm  = parseFloat(row.Valeur_Mesurée)||0;
    const vc  = parseFloat(row.Valeur_Cible)||0;
    const pct = vc>0 ? Math.min(100, Math.round(vm/vc*100)) : 0;
    const pCl = pct>=80?'green':pct>=40?'orange':'red';
    tbody.innerHTML += `<tr>
      <td style="color:#888;font-size:11px">${i+1}</td>
      <td style="max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${(row.Nom_KPI||'').trim()}">${(row.Nom_KPI||'').trim()}</td>
      <td style="font-size:11px;color:#666">${(row.Type_KPI||'—').trim()}</td>
      <td>${row.Mois||'—'}</td>
      <td style="font-weight:bold">${vm}</td>
      <td style="color:#781e34">${vc}</td>
      <td>
        <div style="display:flex;align-items:center;gap:5px">
          <div class="progress-bar"><div class="progress-fill ${pCl}" style="width:${pct}%"></div></div>
          <span style="font-size:11px;color:#555">${pct}%</span>
        </div>
      </td>
      <td><span class="badge ${getPrioClass(row.Priorité)}">${(row.Priorité||'—').trim()}</span></td>
      <td><span class="badge ${getBadgeClass(row.Statut_KPI)}">${(row.Statut_KPI||'—').trim()}</span></td>
    </tr>`;
  });
  if (!sorted.length) {
    tbody.innerHTML = '<tr><td colspan="9" class="empty-msg">Aucune donnée pour les filtres sélectionnés</td></tr>';
  }
}

// ── DB PAGE ────────────────────────────────────────────────
function renderDbProcessTabs() {
  const container = document.getElementById('dbProcessTabs');
  if (!container) return;
  container.innerHTML = '';
  Object.keys(ALL_DATA).forEach(proc => {
    const btn = document.createElement('div');
    btn.className = 'db-proc-tab' + (proc === currentDbProc ? ' active' : '');
    btn.textContent = proc;
    btn.onclick = () => { currentDbProc = proc; renderDbProcessTabs(); renderDbTable(); };
    container.appendChild(btn);
  });
}

window.renderDbTable = function () {
  const search  = (document.getElementById('dbSearch')?.value || '').toLowerCase();
  const rows    = ALL_DATA[currentDbProc] || [];
  const filtered = rows.filter(r =>
    !search || Object.values(r).some(v => String(v||'').toLowerCase().includes(search))
  );
  const tbody = document.getElementById('dbTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  filtered.forEach(row => {
    tbody.innerHTML += `<tr>
      <td>${row.KPI_ID||''}</td>
      <td title="${(row.Nom_KPI||'').trim()}">${(row.Nom_KPI||'').trim()}</td>
      <td>${(row.Type_KPI||'').trim()}</td>
      <td>${row.Mois||''}</td>
      <td style="text-align:center">${row.Valeur_Mesurée??''}</td>
      <td style="text-align:center">${row.Valeur_Cible??''}</td>
      <td>${row.Trimestre||''}</td>
      <td><span class="badge ${getBadgeClass(row.Statut_KPI)}">${(row.Statut_KPI||'').trim()}</span></td>
      <td><span class="badge ${getPrioClass(row.Priorité)}">${(row.Priorité||'').trim()}</span></td>
      <td style="text-align:center">${row.Jours_restants??''}</td>
      <td style="white-space:nowrap">
        <button class="btn-edit" onclick="openEditModal('${row._docId}','${currentDbProc}')">✏️</button>
        <button class="btn btn-danger" onclick="confirmDelete('${row._docId}')">🗑️</button>
      </td>
    </tr>`;
  });
  const countEl = document.getElementById('dbCount');
  if (countEl) countEl.textContent = `${filtered.length} entrée(s) sur ${rows.length} — Processus : ${currentDbProc}`;
};

// ── MODAL ──────────────────────────────────────────────────
window.openEditModal = function (docId, proc) {
  editingDocId   = docId;
  editingProcess = proc;
  const row = (ALL_DATA[proc]||[]).find(r => r._docId === docId);
  if (!row) return;
  document.getElementById('modalTitle').textContent = 'Modifier une entrée';
  document.getElementById('fNomKPI').value        = (row.Nom_KPI||'').trim();
  document.getElementById('fTypeKPI').value       = (row.Type_KPI||'').trim();
  document.getElementById('fMois').value          = row.Mois||'Septembre';
  document.getElementById('fTrimestre').value     = row.Trimestre||'Trimestre 1';
  document.getElementById('fValeurMesuree').value = row.Valeur_Mesurée??'';
  document.getElementById('fValeurCible').value   = row.Valeur_Cible??'';
  document.getElementById('fStatut').value        = row.Statut_KPI||'En Cours';
  document.getElementById('fPriorite').value      = (row.Priorité||'Haute').trim();
  document.getElementById('fFormule').value       = row.Formule||'';
  document.getElementById('fJoursRestants').value = row.Jours_restants??'';
  document.getElementById('fJoursEcoules').value  = row['Jours_écoulés']??'';
  document.getElementById('deleteBtn').style.display = 'inline-block';
  document.getElementById('editModal').classList.add('open');
};

window.openAddModal = function () {
  editingDocId   = null;
  editingProcess = currentDbProc;
  document.getElementById('modalTitle').textContent = 'Ajouter une entrée';
  ['fNomKPI','fTypeKPI','fFormule'].forEach(id => document.getElementById(id).value = '');
  ['fValeurMesuree','fValeurCible','fJoursRestants','fJoursEcoules'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('fMois').value      = 'Septembre';
  document.getElementById('fTrimestre').value = 'Trimestre 1';
  document.getElementById('fStatut').value    = 'En Cours';
  document.getElementById('fPriorite').value  = 'Haute';
  document.getElementById('deleteBtn').style.display = 'none';
  document.getElementById('editModal').classList.add('open');
};

window.saveRow = async function () {
  const proc = editingProcess;
  const existingRows = ALL_DATA[proc] || [];
  const maxId = existingRows.reduce((m,r) => Math.max(m, r.KPI_ID||0), 0);

  const rowData = {
    process_name:    proc,
    KPI_ID:          editingDocId ? (existingRows.find(r=>r._docId===editingDocId)?.KPI_ID || maxId+1) : maxId+1,
    Nom_KPI:         document.getElementById('fNomKPI').value,
    Type_KPI:        document.getElementById('fTypeKPI').value,
    Mois:            document.getElementById('fMois').value,
    Trimestre:       document.getElementById('fTrimestre').value,
    Valeur_Mesurée:  parseFloat(document.getElementById('fValeurMesuree').value)||0,
    Valeur_Cible:    parseFloat(document.getElementById('fValeurCible').value)||0,
    Statut_KPI:      document.getElementById('fStatut').value,
    Priorité:        document.getElementById('fPriorite').value,
    Formule:         document.getElementById('fFormule').value,
    Jours_restants:  parseInt(document.getElementById('fJoursRestants').value)||null,
    'Jours_écoulés': parseInt(document.getElementById('fJoursEcoules').value)||null,
    _updated_at:     new Date().toISOString(),
  };

  try {
    if (editingDocId) {
      await updateDoc(doc(db, 'kpi_rows', editingDocId), rowData);
      showToast('✅ Entrée modifiée');
    } else {
      const newId = `${proc.replace(/[^a-zA-Z0-9]/g,'_')}_${Date.now()}`;
      await setDoc(doc(db, 'kpi_rows', newId), rowData);
      showToast('✅ Entrée ajoutée');
    }
    closeModal();
  } catch(e) {
    console.error(e);
    showToast('❌ Erreur : ' + e.message, true);
  }
};

window.deleteRow = async function () {
  if (!editingDocId) return;
  if (!confirm('Supprimer cette entrée ?')) return;
  try {
    await deleteDoc(doc(db, 'kpi_rows', editingDocId));
    closeModal();
    showToast('🗑️ Entrée supprimée');
  } catch(e) {
    showToast('❌ Erreur : ' + e.message, true);
  }
};

window.confirmDelete = async function (docId) {
  if (!confirm('Supprimer cette entrée ?')) return;
  try {
    await deleteDoc(doc(db, 'kpi_rows', docId));
    showToast('🗑️ Entrée supprimée');
  } catch(e) {
    showToast('❌ Erreur : ' + e.message, true);
  }
};

window.closeModal = function () {
  document.getElementById('editModal').classList.remove('open');
  editingDocId = null; editingProcess = null;
};

// ── EXPORT ─────────────────────────────────────────────────
window.exportData = function () {
  const exportable = {};
  Object.entries(ALL_DATA).forEach(([proc, rows]) => {
    exportable[proc] = rows.map(({_docId, process_name, _updated_at, ...rest}) => rest);
  });
  const blob = new Blob([JSON.stringify(exportable, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'kpis_export.json'; a.click();
  showToast('💾 Données exportées');
};

// ── HELPERS ────────────────────────────────────────────────
function normalizeStatut(s) {
  if (!s) return '';
  const sl = s.trim().toLowerCase();
  if (sl === 'terminé' || sl === 'termine') return 'Terminé';
  if (sl.includes('en cours')) return 'En Cours';
  if (sl.includes('venir')) return 'A Venir';
  return s.trim();
}
function getBadgeClass(s) {
  const n = normalizeStatut(s).toLowerCase();
  if (n === 'terminé') return 'badge-termine';
  if (n === 'en cours') return 'badge-encours';
  if (n === 'a venir') return 'badge-avenir';
  return '';
}
function getPrioClass(p) {
  const pl = (p||'').toLowerCase();
  if (pl.includes('haute')) return 'badge-haute';
  if (pl.includes('moyenne')) return 'badge-moyenne';
  if (pl.includes('basse')) return 'badge-basse';
  return '';
}

window.showToast = function (msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast' + (isError ? ' error' : '') + ' show';
  setTimeout(() => { t.className = 'toast'; }, 3000);
};

// Close modal on overlay click
document.getElementById('editModal')?.addEventListener('click', function(e) {
  if (e.target === this) closeModal();
});
