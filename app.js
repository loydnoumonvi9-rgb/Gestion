import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  updatePassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  runTransaction
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC2CUV3v8zMzx4YKjJqRk2na087vxuGA7Y",
  authDomain: "gestion-cc98a.firebaseapp.com",
  projectId: "gestion-cc98a",
  storageBucket: "gestion-cc98a.firebasestorage.app",
  messagingSenderId: "6026922386",
  appId: "1:6026922386:web:c675870520c2854921194b"
};

const SUPER_ADMIN_UID = "qdb9tzFnM6Xd78BLWfzC8o0jj9D2";
const TVA_RATE = 0.18;
const INSTALL_KEY = "gestion_pwa_installed_v1";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const state = {
  user: null,
  profile: null,
  company: null,
  route: "dashboard",
  deferredPrompt: null,
  searchBon: "",
  searchFacture: "",
  wizard: { step: 1, count: 3, names: [], items: [] },
  data: {
    entreprises: [],
    utilisateurs: [],
    departements: [],
    clients: [],
    produits: [],
    commandes: [],
    factures: [],
    encaissements: [],
    journal: [],
    activites: []
  }
};

const normEmail = (v) => String(v || "").trim().toLowerCase();
const fmt = (n) => `${Math.round(Number(n || 0)).toLocaleString("fr-FR")} FCFA`;
const codeGen = (prefix) => `${prefix}-${Math.floor(100000 + Math.random() * 900000)}`;
const todayStr = () => new Date().toISOString().slice(0, 10);

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3600);
}

function showLoginError(msg) {
  const el = document.getElementById("loginError");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
}

function clearLoginError() {
  const el = document.getElementById("loginError");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
}

function openModal(html) {
  const bg = document.getElementById("modalBg");
  const box = document.getElementById("modalBox");
  box.innerHTML = html;
  bg.classList.remove("hidden");
}

function closeModal() {
  const bg = document.getElementById("modalBg");
  const box = document.getElementById("modalBox");
  bg.classList.add("hidden");
  box.innerHTML = "";
}

document.getElementById("modalBg").addEventListener("click", (e) => {
  if (e.target.id === "modalBg") closeModal();
});

// PWA installable (disparaît après installation)
function isInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true ||
    localStorage.getItem(INSTALL_KEY) === "1"
  );
}

function syncInstallButtons() {
  const hide = isInstalled() || !state.deferredPrompt;
  ["installBtnLogin", "installBtnTop"].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.classList.toggle("hidden", hide);
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  if (isInstalled()) return;
  state.deferredPrompt = e;
  syncInstallButtons();
});

window.addEventListener("appinstalled", () => {
  localStorage.setItem(INSTALL_KEY, "1");
  state.deferredPrompt = null;
  syncInstallButtons();
  toast("Gestion installée.");
});

async function runInstall() {
  if (!state.deferredPrompt) return;
  state.deferredPrompt.prompt();
  const choice = await state.deferredPrompt.userChoice;
  if (choice.outcome === "accepted") localStorage.setItem(INSTALL_KEY, "1");
  state.deferredPrompt = null;
  syncInstallButtons();
}

document.getElementById("installBtnLogin").addEventListener("click", runInstall);
document.getElementById("installBtnTop").addEventListener("click", runInstall);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

// App Firebase secondaire (création / suppression Auth sans déconnecter la session courante)
async function withSecondaryAuth(fn) {
  const secApp = initializeApp(firebaseConfig, `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const secAuth = getAuth(secApp);
  try {
    return await fn(secAuth);
  } finally {
    await signOut(secAuth).catch(() => {});
    await deleteApp(secApp).catch(() => {});
  }
}

async function createAuthUserSafe(email, password) {
  const cleanEmail = normEmail(email);
  return withSecondaryAuth(async (secAuth) => {
    try {
      const cred = await createUserWithEmailAndPassword(secAuth, cleanEmail, password);
      return cred.user.uid;
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        const cred = await signInWithEmailAndPassword(secAuth, cleanEmail, password);
        return cred.user.uid;
      }
      throw err;
    }
  });
}

async function deleteAuthUserSafe(email, password) {
  if (!email || !password) return false;
  return withSecondaryAuth(async (secAuth) => {
    try {
      const cred = await signInWithEmailAndPassword(secAuth, normEmail(email), password);
      await deleteUser(cred.user);
      return true;
    } catch {
      return false;
    }
  });
}

// Activités & Journal SYSCOHADA
async function logActivite(cid, departement, message) {
  if (!cid) return;
  await addDoc(collection(db, "entreprises", cid, "activites"), {
    date: todayStr(),
    departement,
    message,
    auteur: state.profile?.nom || state.user?.email || "Système",
    createdAt: serverTimestamp()
  });
}

async function addJournal(cid, piece, libelle, lignes) {
  const totalDebit = lignes.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCredit = lignes.reduce((s, l) => s + Number(l.credit || 0), 0);
  if (Math.round(totalDebit) !== Math.round(totalCredit)) {
    throw new Error("Écriture comptable non équilibrée.");
  }
  await addDoc(collection(db, "entreprises", cid, "journal"), {
    date: todayStr(),
    piece,
    libelle,
    lignes,
    totalDebit,
    totalCredit,
    createdAt: serverTimestamp()
  });
}

// Connexion & AuthState
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearLoginError();
  const btn = document.getElementById("loginBtn");
  const email = normEmail(document.getElementById("loginEmail").value);
  const password = document.getElementById("loginPassword").value;
  btn.disabled = true;
  btn.textContent = "Connexion...";
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    const map = {
      "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
      "auth/user-not-found": "Compte introuvable.",
      "auth/wrong-password": "Mot de passe incorrect.",
      "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard."
    };
    showLoginError(map[err.code] || `Connexion refusée (${err.code || err.message}).`);
  } finally {
    btn.disabled = false;
    btn.textContent = "Se connecter";
  }
});

document.getElementById("logoutBtn").addEventListener("click", () => signOut(auth));
document.getElementById("burgerBtn").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    state.user = null;
    state.profile = null;
    state.company = null;
    document.getElementById("appShell").classList.add("hidden");
    document.getElementById("loginView").classList.remove("hidden");
    syncInstallButtons();
    return;
  }

  try {
    state.user = user;
    const isSuper = user.uid === SUPER_ADMIN_UID;
    const profSnap = await getDoc(doc(db, "utilisateurs", user.uid));

    if (!profSnap.exists() && !isSuper) {
      showLoginError("Profil utilisateur introuvable dans Firestore.");
      await signOut(auth);
      return;
    }

    state.profile = profSnap.exists()
      ? { id: profSnap.id, ...profSnap.data() }
      : { id: user.uid, nom: "Super Admin", email: normEmail(user.email), role: "super_admin" };

    if (isSuper) {
      state.profile.role = "super_admin";
      state.company = null;
    } else {
      if (state.profile.actif === false) {
        showLoginError("Votre compte est désactivé.");
        await signOut(auth);
        return;
      }
      const compSnap = await getDoc(doc(db, "entreprises", state.profile.entrepriseId));
      if (!compSnap.exists()) {
        showLoginError("Entreprise ou boutique introuvable.");
        await signOut(auth);
        return;
      }
      state.company = { id: compSnap.id, ...compSnap.data() };
      if (state.company.statut === "bloque") {
        showLoginError("Entreprise bloquée par le Super Admin.");
        await signOut(auth);
        return;
      }
    }

    clearLoginError();
    applyThemeColor(state.profile.couleur || state.company?.docStyle?.couleur || "#1d63ed");
    document.getElementById("loginView").classList.add("hidden");
    document.getElementById("appShell").classList.remove("hidden");
    syncInstallButtons();

    const r = state.profile.role;
    if (r === "super_admin") state.route = "super_admin";
    else if (r === "commercial") state.route = "commandes";
    else if (r === "magasinier") state.route = "stock";
    else if (r === "comptable") state.route = "factures";
    else state.route = "dashboard";

    await loadAll();
    renderShell();
    renderRoute();
  } catch (err) {
    showLoginError(`Erreur de chargement : ${err.code || err.message || "accès refusé"}.`);
    await signOut(auth).catch(() => {});
  }
});

function applyThemeColor(hex) {
  if (!hex) return;
  document.documentElement.style.setProperty("--brand", hex);
}

async function loadAll() {
  if (state.profile.role === "super_admin") {
    const [eSnap, uSnap] = await Promise.all([
      getDocs(collection(db, "entreprises")),
      getDocs(collection(db, "utilisateurs"))
    ]);
    state.data.entreprises = eSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.data.utilisateurs = uSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return;
  }

  const cid = state.company.id;
  const readSub = async (name) => {
    try {
      const snap = await getDocs(collection(db, "entreprises", cid, name));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      return [];
    }
  };

  const [departements, clients, produits, commandes, factures, encaissements, journal, activites] =
    await Promise.all([
      readSub("departements"),
      readSub("clients"),
      readSub("produits"),
      readSub("commandes"),
      readSub("factures"),
      readSub("encaissements"),
      readSub("journal"),
      readSub("activites")
    ]);

  let utilisateurs = [];
  try {
    const uSnap = await getDocs(query(collection(db, "utilisateurs"), where("entrepriseId", "==", cid)));
    utilisateurs = uSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    utilisateurs = [];
  }

  state.data = {
    ...state.data,
    utilisateurs,
    departements,
    clients,
    produits,
    commandes,
    factures,
    encaissements,
    journal,
    activites
  };
}

function getBadges() {
  const bonsAttente = state.data.commandes.filter((c) => c.statut === "en_attente_magasin").length;
  const bonsValides = state.data.commandes.filter((c) => c.statut === "valide_magasin").length;
  const factImpayees = state.data.factures.filter((f) => Number(f.reste || 0) > 0).length;
  return { bonsAttente, bonsValides, factImpayees };
}

function renderShell() {
  const p = state.profile;
  const c = state.company;
  const b = getBadges();

  document.getElementById("userName").textContent = p.nom || p.email;
  document.getElementById("userRole").textContent = p.role + (p.departement ? ` • ${p.departement}` : "");
  document.getElementById("orgBadge").textContent =
    p.role === "super_admin" ? "Super Admin" : `${c.nom} (${c.type || "entreprise"})`;

  const avatar = document.getElementById("userAvatar");
  if (p.photo) {
    avatar.src = p.photo;
    avatar.classList.remove("hidden");
  } else {
    avatar.classList.add("hidden");
  }

  const isBoutique = c?.type === "boutique";
  let items = [];

  if (p.role === "super_admin") {
    items = [["super_admin", "Entreprises & Boutiques", 0]];
  } else if (p.role === "patron" && isBoutique) {
    items = [
      ["dashboard", "Dashboard Boutique", 0],
      ["clients", "Clients", 0],
      ["stock", "Stock (3 étapes)", 0],
      ["commandes", "Commandes & Bons", b.bonsAttente],
      ["factures", "Factures & Règlements", b.factImpayees],
      ["journal", "Journal SYSCOHADA", 0],
      ["rapports", "Rapports", 0],
      ["documents", "Modèle Factures/Bons", 0],
      ["parametres", "Paramètres", 0]
    ];
  } else if (p.role === "patron") {
    items = [
      ["dashboard", "Vue Patron", 0],
      ["departements", "Départements & Équipe", 0],
      ["rapports", "Rapports & Activités", 0],
      ["documents", "Modèle Factures/Bons", 0],
      ["parametres", "Paramètres", 0]
    ];
  } else if (p.role === "commercial") {
    items = [
      ["clients", "Clients", 0],
      ["commandes", "Commandes & Bons", b.bonsAttente],
      ["parametres", "Paramètres", 0]
    ];
  } else if (p.role === "magasinier") {
    items = [
      ["stock", "Stock (3 étapes)", 0],
      ["commandes", "Bons à valider", b.bonsAttente],
      ["parametres", "Paramètres", 0]
    ];
  } else if (p.role === "comptable") {
    items = [
      ["factures", "Bons validés & Factures", b.bonsValides + b.factImpayees],
      ["journal", "Journal SYSCOHADA", 0],
      ["rapports", "Rapports", 0],
      ["parametres", "Paramètres", 0]
    ];
  }

  const nav = document.getElementById("navList");
  nav.innerHTML = "";
  items.forEach(([key, label, count]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `nav-btn ${state.route === key ? "active" : ""}`;
    btn.innerHTML = `<span>${label}</span>${count > 0 ? `<span class="notif">${count}</span>` : ""}`;
    btn.onclick = () => {
      state.route = key;
      document.getElementById("sidebar").classList.remove("open");
      renderShell();
      renderRoute();
    };
    nav.appendChild(btn);
  });
}

function renderRoute() {
  const el = document.getElementById("content");
  el.className = "content anim-in";
  const map = {
    super_admin: renderSuperAdmin,
    dashboard: renderDashboard,
    departements: renderDepartements,
    clients: renderClients,
    stock: renderStock,
    commandes: renderCommandes,
    factures: renderFactures,
    journal: renderJournal,
    rapports: renderRapports,
    documents: renderDocuments,
    parametres: renderParametres
  };
  (map[state.route] || renderDashboard)(el);
}

// 1. SUPER ADMIN
function renderSuperAdmin(el) {
  const list = state.data.entreprises;
  const actives = list.filter((e) => e.statut !== "bloque");
  const mrr = actives.reduce((s, e) => s + Number(e.pack || 0), 0);

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><small>Clients total</small><strong>${list.length}</strong></div>
      <div class="kpi"><small>Actifs</small><strong>${actives.length}</strong></div>
      <div class="kpi"><small>Revenu mensuel</small><strong>${fmt(mrr)}</strong></div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Créer une entreprise ou boutique</div></div>
      <form id="saCreateForm" class="grid-form">
        <select name="type">
          <option value="entreprise">Entreprise</option>
          <option value="boutique">Boutique</option>
        </select>
        <input name="nom" placeholder="Nom de la société / boutique" required />
        <select name="pack">
          <option value="5000">Pack 5 000 FCFA / mois</option>
          <option value="15000">Pack 15 000 FCFA / mois</option>
          <option value="25000">Pack 25 000 FCFA / mois</option>
        </select>
        <input name="patronNom" placeholder="Nom du chef / patron" required />
        <input name="patronEmail" type="email" placeholder="E-mail du chef / patron" required />
        <input name="patronMdp" type="password" minlength="6" placeholder="Mot de passe de départ" required />
        <button id="saCreateBtn" class="btn btn-primary" type="submit">Créer</button>
      </form>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Liste des clients</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nom</th><th>Type</th><th>Pack</th><th>Statut</th><th>Actions</th></tr></thead>
          <tbody>
            ${list.map((e) => `
              <tr>
                <td><strong>${e.nom}</strong><br><small>${e.email || ""}</small></td>
                <td><span class="badge b-info">${e.type || "entreprise"}</span></td>
                <td>${fmt(e.pack)}</td>
                <td><span class="badge ${e.statut === "bloque" ? "b-err" : "b-ok"}">${e.statut || "actif"}</span></td>
                <td>
                  <button class="btn btn-sm btn-outline" onclick="window.__toggleOrg('${e.id}','${e.statut || "actif"}')">
                    ${e.statut === "bloque" ? "Réactiver" : "Bloquer"}
                  </button>
                  <button class="btn btn-sm btn-err" onclick="window.__deleteOrg('${e.id}')">Supprimer tout</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("saCreateForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("saCreateBtn");
    btn.disabled = true;
    btn.textContent = "Création...";
    try {
      const f = new FormData(e.target);
      const email = normEmail(f.get("patronEmail"));
      const mdp = f.get("patronMdp");
      const type = f.get("type");
      const nom = f.get("nom").trim();
      const pack = Number(f.get("pack"));

      const compRef = await addDoc(collection(db, "entreprises"), {
        nom,
        type,
        pack,
        email,
        statut: "actif",
        docStyle: { nom, adresse: "", telephone: "", email, logo: "", mentions: "Merci pour votre confiance.", couleur: "#1d63ed" },
        createdAt: serverTimestamp()
      });

      const uid = await createAuthUserSafe(email, mdp);
      await setDoc(doc(db, "utilisateurs", uid), {
        nom: f.get("patronNom").trim(),
        email,
        mdp,
        role: "patron",
        departement: "Direction",
        entrepriseId: compRef.id,
        photo: "",
        couleur: "#1d63ed",
        actif: true
      });

      e.target.reset();
      toast("Client créé.");
      await loadAll();
      renderSuperAdmin(el);
    } catch (err) {
      toast(`Erreur : ${err.code || err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "Créer";
    }
  });
}

window.__toggleOrg = async (id, statut) => {
  const next = statut === "bloque" ? "actif" : "bloque";
  await updateDoc(doc(db, "entreprises", id), { statut: next });
  toast(next === "bloque" ? "Entreprise bloquée." : "Entreprise réactivée.");
  await loadAll();
  renderSuperAdmin(document.getElementById("content"));
};

window.__deleteOrg = async (id) => {
  if (!confirm("Supprimer définitivement l'entreprise, ses données et ses comptes Auth ?")) return;
  try {
    const subs = ["departements", "clients", "produits", "commandes", "factures", "encaissements", "journal", "activites"];
    for (const s of subs) {
      const snap = await getDocs(collection(db, "entreprises", id, s));
      for (const d of snap.docs) await deleteDoc(d.ref);
    }
    const uSnap = await getDocs(query(collection(db, "utilisateurs"), where("entrepriseId", "==", id)));
    for (const u of uSnap.docs) {
      const ud = u.data();
      await deleteAuthUserSafe(ud.email, ud.mdp);
      await deleteDoc(u.ref);
    }
    await deleteDoc(doc(db, "entreprises", id));
    toast("Suppression complète effectuée.");
    await loadAll();
    renderSuperAdmin(document.getElementById("content"));
  } catch (err) {
    toast(`Erreur suppression : ${err.message}`);
  }
};

// DASHBOARD PATRON / BOUTIQUE
function renderDashboard(el) {
  const ventes = state.data.factures.reduce((s, f) => s + Number(f.ttc || 0), 0);
  const creances = state.data.factures.reduce((s, f) => s + Number(f.reste || 0), 0);
  const stockVal = state.data.produits.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prix || 0), 0);
  const tva = state.data.factures.reduce((s, f) => s + Number(f.tva || 0), 0);

  const byClient = {};
  state.data.factures.forEach((f) => {
    byClient[f.clientNom] = (byClient[f.clientNom] || 0) + Number(f.ttc || 0);
  });
  const topClients = Object.entries(byClient).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxClient = Math.max(1, ...topClients.map((x) => x[1]));

  const byMonth = {};
  state.data.factures.forEach((f) => {
    const m = (f.date || todayStr()).slice(0, 7);
    byMonth[m] = (byMonth[m] || 0) + Number(f.ttc || 0);
  });
  const months = Object.entries(byMonth).sort((a, b) => a[0].localeCompare(b[0]));
  const maxMonth = Math.max(1, ...months.map((x) => x[1]));

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><small>Ventes TTC</small><strong>${fmt(ventes)}</strong></div>
      <div class="kpi"><small>Créances clients</small><strong>${fmt(creances)}</strong></div>
      <div class="kpi"><small>Valeur du stock</small><strong>${fmt(stockVal)}</strong></div>
      <div class="kpi"><small>TVA à reverser</small><strong>${fmt(tva)}</strong></div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Évolution des ventes</div></div>
      ${months.length ? months.map(([m, v]) => `
        <div class="bar-row">
          <span>${m}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((v / maxMonth) * 100)}%"></div></div>
          <strong>${fmt(v)}</strong>
        </div>
      `).join("") : "<p style='color:var(--muted)'>Aucune vente enregistrée.</p>"}
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Classement des bons clients</div></div>
      ${topClients.length ? topClients.map(([n, v]) => `
        <div class="bar-row">
          <span>${n}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((v / maxClient) * 100)}%"></div></div>
          <strong>${fmt(v)}</strong>
        </div>
      `).join("") : "<p style='color:var(--muted)'>Aucun client facturé.</p>"}
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Activités récentes des départements</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Département</th><th>Activité</th><th>Auteur</th></tr></thead>
          <tbody>
            ${state.data.activites.slice().reverse().slice(0, 15).map((a) => `
              <tr><td>${a.date}</td><td><span class="badge b-info">${a.departement}</span></td><td>${a.message}</td><td>${a.auteur}</td></tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// DÉPARTEMENTS & RESPONSABLES
function renderDepartements(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-head"><div class="card-title">Créer un département</div></div>
      <form id="deptForm" class="grid-form">
        <input name="nom" placeholder="Ex : Commercial, Magasin, Comptabilité" required />
        <button class="btn btn-primary" type="submit">Ajouter</button>
      </form>
      <div style="margin-top:12px;">
        ${state.data.departements.map((d) => `<span class="badge b-info" style="margin-right:6px;">${d.nom}</span>`).join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Créer un responsable de département</div></div>
      <form id="respForm" class="grid-form">
        <input name="nom" placeholder="Nom complet" required />
        <input name="email" type="email" placeholder="E-mail" required />
        <input name="mdp" type="password" minlength="6" placeholder="Mot de passe de départ" required />
        <select name="role">
          <option value="commercial">Commercial</option>
          <option value="magasinier">Magasinier</option>
          <option value="comptable">Comptable</option>
        </select>
        <input name="departement" placeholder="Département (ex : Magasin)" required />
        <button class="btn btn-primary" type="submit">Créer compte</button>
      </form>
    </div>
  `;

  document.getElementById("deptForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nom = new FormData(e.target).get("nom").trim();
    await addDoc(collection(db, "entreprises", state.company.id, "departements"), { nom });
    await logActivite(state.company.id, "Direction", `Département créé : ${nom}`);
    e.target.reset();
    toast("Département ajouté.");
    await loadAll();
    renderDepartements(el);
  });

  document.getElementById("respForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const email = normEmail(f.get("email"));
    const mdp = f.get("mdp");
    const role = f.get("role");
    const departement = f.get("departement").trim();
    const uid = await createAuthUserSafe(email, mdp);
    await setDoc(doc(db, "utilisateurs", uid), {
      nom: f.get("nom").trim(),
      email,
      mdp,
      role,
      departement,
      entrepriseId: state.company.id,
      photo: "",
      couleur: "#1d63ed",
      actif: true
    });
    await logActivite(state.company.id, "Direction", `Compte ${role} créé (${email})`);
    e.target.reset();
    toast("Responsable créé.");
    await loadAll();
  });
}

// CLIENTS (Commercial ou Boutique)
function renderClients(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-head"><div class="card-title">Nouveau client</div></div>
      <form id="clientForm" class="grid-form">
        <input name="nom" placeholder="Nom du client" required />
        <input name="telephone" placeholder="Téléphone" />
        <select name="assujettiTVA">
          <option value="true">TVA 18% : Oui</option>
          <option value="false">TVA 18% : Non</option>
        </select>
        <button class="btn btn-primary" type="submit">Enregistrer</button>
      </form>
    </div>
    <div class="card">
      <div class="card-head"><div class="card-title">Clients</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Client</th><th>Téléphone</th><th>TVA 18%</th></tr></thead>
          <tbody>
            ${state.data.clients.map((c) => `
              <tr><td><strong>${c.nom}</strong></td><td>${c.telephone || "—"}</td><td>${c.assujettiTVA ? "Oui" : "Non"}</td></tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("clientForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const nom = f.get("nom").trim();
    await addDoc(collection(db, "entreprises", state.company.id, "clients"), {
      nom,
      telephone: (f.get("telephone") || "").trim(),
      assujettiTVA: f.get("assujettiTVA") === "true"
    });
    await logActivite(state.company.id, "Commercial", `Client ajouté : ${nom}`);
    e.target.reset();
    toast("Client enregistré.");
    await loadAll();
    renderClients(el);
  });
}

// STOCK (Assistant 3 étapes + CRUD + alerte stock faible)
function renderStock(el) {
  const w = state.wizard;
  const low = state.data.produits.filter((p) => Number(p.qte || 0) <= Number(p.seuil || 5));

  el.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div class="card-title">Nouvel stock / Entrée stock de départ (3 étapes)</div>
        <span class="badge b-info">Étape ${w.step} / 3</span>
      </div>
      <div id="wizardBody"></div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">État du stock ${low.length ? `<span class="badge b-warn">${low.length} stock faible</span>` : ""}</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Produit</th><th>Quantité</th><th>Prix unitaire</th><th>Seuil</th><th>Actions</th></tr></thead>
          <tbody>
            ${state.data.produits.map((p) => {
              const isLow = Number(p.qte || 0) <= Number(p.seuil || 5);
              return `
                <tr>
                  <td><strong>${p.nom}</strong></td>
                  <td><span class="badge ${isLow ? "b-warn" : "b-ok"}">${p.qte}</span></td>
                  <td>${fmt(p.prix)}</td>
                  <td>${p.seuil || 5}</td>
                  <td>
                    <button class="btn btn-sm btn-outline" onclick="window.__editProd('${p.id}')">Modifier</button>
                    <button class="btn btn-sm btn-err" onclick="window.__delProd('${p.id}')">Supprimer</button>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const body = document.getElementById("wizardBody");
  if (w.step === 1) {
    body.innerHTML = `
      <div class="grid-form">
        <div class="field"><label>Combien de produits vendez-vous ?</label><input id="wCount" type="number" min="1" max="30" value="${w.count}" /></div>
        <div style="align-self:end;margin-bottom:12px;"><button id="wNext1" class="btn btn-primary">Suivant</button></div>
      </div>
    `;
    document.getElementById("wNext1").onclick = () => {
      w.count = Math.max(1, Math.min(30, Number(document.getElementById("wCount").value || 1)));
      w.names = Array.from({ length: w.count }, (_, i) => w.names[i] || "");
      w.step = 2;
      renderStock(el);
    };
  } else if (w.step === 2) {
    body.innerHTML = `
      <div class="grid-form">
        ${w.names.map((n, i) => `<input class="w-name" data-i="${i}" value="${n}" placeholder="Nom produit ${i + 1}" required />`).join("")}
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;">
        <button id="wBack2" class="btn btn-outline">Retour</button>
        <button id="wNext2" class="btn btn-primary">Suivant</button>
      </div>
    `;
    document.getElementById("wBack2").onclick = () => { w.step = 1; renderStock(el); };
    document.getElementById("wNext2").onclick = () => {
      const inputs = [...document.querySelectorAll(".w-name")];
      w.names = inputs.map((inp, i) => inp.value.trim() || `Produit ${i + 1}`);
      w.items = w.names.map((nom, i) => ({
        nom,
        qte: w.items[i]?.qte ?? 10,
        prix: w.items[i]?.prix ?? 1000,
        seuil: w.items[i]?.seuil ?? 5
      }));
      w.step = 3;
      renderStock(el);
    };
  } else {
    body.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Produit</th><th>Qté départ</th><th>Prix FCFA</th><th>Seuil alerte</th></tr></thead>
          <tbody>
            ${w.items.map((it, i) => `
              <tr>
                <td><strong>${it.nom}</strong></td>
                <td><input type="number" min="0" class="w-qte" data-i="${i}" value="${it.qte}" /></td>
                <td><input type="number" min="0" class="w-prix" data-i="${i}" value="${it.prix}" /></td>
                <td><input type="number" min="0" class="w-seuil" data-i="${i}" value="${it.seuil}" /></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;">
        <button id="wBack3" class="btn btn-outline">Retour</button>
        <button id="wSave" class="btn btn-ok">Enregistrer</button>
      </div>
    `;
    document.getElementById("wBack3").onclick = () => { w.step = 2; renderStock(el); };
    document.getElementById("wSave").onclick = async () => {
      const qtes = [...document.querySelectorAll(".w-qte")];
      const prixs = [...document.querySelectorAll(".w-prix")];
      const seuils = [...document.querySelectorAll(".w-seuil")];
      for (let i = 0; i < w.items.length; i++) {
        await addDoc(collection(db, "entreprises", state.company.id, "produits"), {
          nom: w.items[i].nom,
          qte: Number(qtes[i].value || 0),
          prix: Number(prixs[i].value || 0),
          seuil: Number(seuils[i].value || 5)
        });
      }
      await logActivite(state.company.id, "Magasin", `Entrée stock de départ (${w.items.length} produits)`);
      state.wizard = { step: 1, count: 3, names: [], items: [] };
      toast("Stock enregistré.");
      await loadAll();
      renderStock(el);
    };
  }
}

window.__editProd = (id) => {
  const p = state.data.produits.find((x) => x.id === id);
  if (!p) return;
  openModal(`
    <div class="card-head"><div class="card-title">Modifier ${p.nom}</div><button class="btn btn-sm btn-outline" onclick="window.__closeModal()">Fermer</button></div>
    <form id="editProdForm" class="grid-form">
      <input name="nom" value="${p.nom}" required />
      <input name="qte" type="number" min="0" value="${p.qte}" required />
      <input name="prix" type="number" min="0" value="${p.prix}" required />
      <input name="seuil" type="number" min="0" value="${p.seuil || 5}" required />
      <button class="btn btn-primary" type="submit">Valider</button>
    </form>
  `);
  document.getElementById("editProdForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await updateDoc(doc(db, "entreprises", state.company.id, "produits", id), {
      nom: f.get("nom").trim(),
      qte: Number(f.get("qte")),
      prix: Number(f.get("prix")),
      seuil: Number(f.get("seuil"))
    });
    closeModal();
    toast("Produit mis à jour.");
    await loadAll();
    renderStock(document.getElementById("content"));
  });
};
window.__closeModal = closeModal;

window.__delProd = async (id) => {
  if (!confirm("Supprimer ce produit ?")) return;
  await deleteDoc(doc(db, "entreprises", state.company.id, "produits", id));
  toast("Produit supprimé.");
  await loadAll();
  renderStock(document.getElementById("content"));
};

// COMMANDES & BONS D'ENLÈVEMENT (BON-xxxxxx)
function renderCommandes(el) {
  const canCreate = state.profile.role === "commercial" || (state.profile.role === "patron" && state.company.type === "boutique");
  const canValidateStock = state.profile.role === "magasinier" || (state.profile.role === "patron" && state.company.type === "boutique");

  const filtered = state.data.commandes.filter((c) =>
    !state.searchBon || String(c.bonNum || "").toLowerCase().includes(state.searchBon.toLowerCase())
  );

  el.innerHTML = `
    ${canCreate ? `
      <div class="card">
        <div class="card-head"><div class="card-title">Créer une commande &amp; bon d'enlèvement</div></div>
        <form id="cmdForm" class="grid-form">
          <select name="clientId" required>
            <option value="">Client...</option>
            ${state.data.clients.map((c) => `<option value="${c.id}">${c.nom}</option>`).join("")}
          </select>
          <select name="prodId" required>
            <option value="">Produit...</option>
            ${state.data.produits.map((p) => `<option value="${p.id}">${p.nom} (Stock: ${p.qte})</option>`).join("")}
          </select>
          <input name="qte" type="number" min="1" value="1" required />
          <button class="btn btn-primary" type="submit">Valider commande</button>
        </form>
      </div>
    ` : ""}

    <div class="card">
      <div class="card-head">
        <div class="card-title">Bons d'enlèvement</div>
        <input id="searchBonInput" placeholder="Rechercher BON-xxxxxx" value="${state.searchBon}" style="max-width:240px;" />
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th>HT</th><th>Statut</th><th>Actions</th></tr></thead>
          <tbody>
            ${filtered.map((c) => `
              <tr>
                <td><strong>${c.bonNum}</strong></td>
                <td>${c.clientNom}</td>
                <td>${c.prodNom}</td>
                <td>${c.qte}</td>
                <td>${fmt(c.ht)}</td>
                <td><span class="badge ${c.statut === "valide_magasin" ? "b-ok" : "b-warn"}">${c.statut}</span></td>
                <td>
                  <button class="btn btn-sm btn-outline" onclick="window.__printBon('${c.id}')">Imprimer</button>
                  ${canValidateStock && c.statut === "en_attente_magasin"
                    ? `<button class="btn btn-sm btn-ok" onclick="window.__validerStock('${c.id}')">Valider sortie stock</button>`
                    : ""}
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("searchBonInput").addEventListener("input", (e) => {
    state.searchBon = e.target.value;
    renderCommandes(el);
  });

  const form = document.getElementById("cmdForm");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const client = state.data.clients.find((x) => x.id === f.get("clientId"));
      const prod = state.data.produits.find((x) => x.id === f.get("prodId"));
      const qte = Number(f.get("qte"));
      if (!client || !prod) return;
      if (Number(prod.qte || 0) < qte) {
        toast("Stock insuffisant pour créer cette commande.");
        return;
      }
      const bonNum = codeGen("BON");
      await addDoc(collection(db, "entreprises", state.company.id, "commandes"), {
        bonNum,
        date: todayStr(),
        clientId: client.id,
        clientNom: client.nom,
        assujettiTVA: Boolean(client.assujettiTVA),
        prodId: prod.id,
        prodNom: prod.nom,
        qte,
        prix: Number(prod.prix || 0),
        ht: qte * Number(prod.prix || 0),
        statut: "en_attente_magasin",
        factureGeneree: false
      });
      await logActivite(state.company.id, "Commercial", `Commande ${bonNum} (${qte} ${prod.nom} pour ${client.nom})`);
      toast(`Bon ${bonNum} envoyé au Magasin.`);
      await loadAll();
      renderShell();
      renderCommandes(el);
    });
  }
}

window.__validerStock = async (cmdId) => {
  const cmd = state.data.commandes.find((x) => x.id === cmdId);
  if (!cmd || cmd.statut !== "en_attente_magasin") return;
  const prodRef = doc(db, "entreprises", state.company.id, "produits", cmd.prodId);
  const cmdRef = doc(db, "entreprises", state.company.id, "commandes", cmd.id);

  try {
    await runTransaction(db, async (tx) => {
      const cSnap = await tx.get(cmdRef);
      const pSnap = await tx.get(prodRef);
      if (!cSnap.exists() || !pSnap.exists()) throw new Error("Données introuvables.");
      const cData = cSnap.data();
      const pData = pSnap.data();
      if (cData.statut !== "en_attente_magasin") throw new Error("Bon déjà validé.");
      const nextQte = Number(pData.qte || 0) - Number(cData.qte || 0);
      if (nextQte < 0) throw new Error("Stock insuffisant.");
      tx.update(prodRef, { qte: nextQte });
      tx.update(cmdRef, { statut: "valide_magasin" });
    });
    await logActivite(state.company.id, "Magasin", `Sortie stock validée pour ${cmd.bonNum}`);
    toast("Sortie stock validée, bon transmis au Comptable.");
    await loadAll();
    renderShell();
    renderCommandes(document.getElementById("content"));
  } catch (err) {
    toast(err.message);
  }
};

window.__printBon = (cmdId) => {
  const c = state.data.commandes.find((x) => x.id === cmdId);
  const st = state.company.docStyle || {};
  if (!c) return;
  openModal(`
    <div style="border-bottom:2px solid ${st.couleur || "#1d63ed"};padding-bottom:10px;margin-bottom:12px;display:flex;justify-content:space-between;">
      <div>
        ${st.logo ? `<img src="${st.logo}" style="max-height:48px;display:block;margin-bottom:6px;" />` : ""}
        <strong>${st.nom || state.company.nom}</strong><br><small>${st.adresse || ""} • ${st.telephone || ""}</small>
      </div>
      <div style="text-align:right;"><strong>${c.bonNum}</strong><br><small>${c.date}</small></div>
    </div>
    <p><strong>Client :</strong> ${c.clientNom}</p>
    <p><strong>Article :</strong> ${c.prodNom} — Qté : ${c.qte} — HT : ${fmt(c.ht)}</p>
    <p style="margin-top:14px;color:var(--muted);font-size:0.84rem;">${st.mentions || ""}</p>
    <div class="no-print" style="margin-top:14px;display:flex;gap:8px;">
      <button class="btn btn-primary" onclick="window.print()">Imprimer</button>
      <button class="btn btn-outline" onclick="window.__closeModal()">Fermer</button>
    </div>
  `);
};

// FACTURES & RÈGLEMENTS (FAC-xxxxxx)
function renderFactures(el) {
  const bonsValides = state.data.commandes.filter((c) => c.statut === "valide_magasin" && !c.factureGeneree);
  const filtered = state.data.factures.filter((f) =>
    !state.searchFacture || String(f.facNum || "").toLowerCase().includes(state.searchFacture.toLowerCase())
  );

  el.innerHTML = `
    <div class="card">
      <div class="card-head"><div class="card-title">Bons validés par le Magasin (prêts pour facturation)</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Bon</th><th>Client</th><th>HT</th><th>TVA 18%</th><th>Action</th></tr></thead>
          <tbody>
            ${bonsValides.map((b) => `
              <tr>
                <td><strong>${b.bonNum}</strong></td>
                <td>${b.clientNom}</td>
                <td>${fmt(b.ht)}</td>
                <td>${b.assujettiTVA ? "Oui" : "Non"}</td>
                <td><button class="btn btn-sm btn-primary" onclick="window.__genFacture('${b.id}')">Générer facture</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">Factures</div>
        <input id="searchFacInput" placeholder="Rechercher FAC-xxxxxx" value="${state.searchFacture}" style="max-width:240px;" />
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Facture</th><th>Client</th><th>HT</th><th>TVA</th><th>TTC</th><th>Reste</th><th>Actions</th></tr></thead>
          <tbody>
            ${filtered.map((f) => `
              <tr>
                <td><strong>${f.facNum}</strong></td>
                <td>${f.clientNom}</td>
                <td>${fmt(f.ht)}</td>
                <td>${fmt(f.tva)}</td>
                <td><strong>${fmt(f.ttc)}</strong></td>
                <td><span class="badge ${Number(f.reste) > 0 ? "b-warn" : "b-ok"}">${fmt(f.reste)}</span></td>
                <td>
                  <button class="btn btn-sm btn-outline" onclick="window.__printFac('${f.id}')">Imprimer</button>
                  ${Number(f.reste) > 0 ? `<button class="btn btn-sm btn-ok" onclick="window.__reglerFac('${f.id}')">RÉGLER</button>` : ""}
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("searchFacInput").addEventListener("input", (e) => {
    state.searchFacture = e.target.value;
    renderFactures(el);
  });
}

window.__genFacture = async (bonId) => {
  const bon = state.data.commandes.find((x) => x.id === bonId);
  if (!bon || bon.factureGeneree) return;
  const ht = Number(bon.ht || 0);
  const tva = bon.assujettiTVA ? Math.round(ht * TVA_RATE) : 0;
  const ttc = ht + tva;
  const facNum = codeGen("FAC");

  await addDoc(collection(db, "entreprises", state.company.id, "factures"), {
    facNum,
    bonNum: bon.bonNum,
    date: todayStr(),
    clientId: bon.clientId,
    clientNom: bon.clientNom,
    ht,
    tva,
    ttc,
    paye: 0,
    reste: ttc
  });

  const lignes = bon.assujettiTVA
    ? [
        { compte: "411", debit: ttc, credit: 0 },
        { compte: "701", debit: 0, credit: ht },
        { compte: "443", debit: 0, credit: tva }
      ]
    : [
        { compte: "411", debit: ttc, credit: 0 },
        { compte: "701", debit: 0, credit: ht }
      ];

  await addJournal(state.company.id, facNum, `Facture ${facNum} (${bon.clientNom})`, lignes);
  await updateDoc(doc(db, "entreprises", state.company.id, "commandes", bon.id), { factureGeneree: true });
  await logActivite(state.company.id, "Comptabilité", `Facture ${facNum} générée`);
  toast(`Facture ${facNum} créée.`);
  await loadAll();
  renderShell();
  renderFactures(document.getElementById("content"));
};

window.__reglerFac = (facId) => {
  const f = state.data.factures.find((x) => x.id === facId);
  if (!f) return;
  openModal(`
    <div class="card-head"><div class="card-title">Régler ${f.facNum} (Reste : ${fmt(f.reste)})</div><button class="btn btn-sm btn-outline" onclick="window.__closeModal()">Fermer</button></div>
    <form id="regForm" class="grid-form">
      <input name="montant" type="number" min="1" max="${f.reste}" value="${f.reste}" required />
      <select name="mode">
        <option value="Espèces">Espèces</option>
        <option value="Flooz">Flooz</option>
        <option value="T-Money">T-Money</option>
        <option value="Virement">Virement</option>
      </select>
      <button class="btn btn-ok" type="submit">Valider règlement</button>
    </form>
  `);
  document.getElementById("regForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const montant = Math.min(Number(f.reste), Math.max(1, Number(form.get("montant"))));
    const mode = form.get("mode");
    const compte = mode === "Espèces" ? "571" : "521";

    await addDoc(collection(db, "entreprises", state.company.id, "encaissements"), {
      facNum: f.facNum,
      clientNom: f.clientNom,
      mode,
      montant,
      date: todayStr()
    });
    await updateDoc(doc(db, "entreprises", state.company.id, "factures", f.id), {
      paye: Number(f.paye || 0) + montant,
      reste: Math.max(0, Number(f.reste || 0) - montant)
    });
    await addJournal(state.company.id, `REG-${f.facNum}`, `Règlement ${mode} — ${f.facNum}`, [
      { compte, debit: montant, credit: 0 },
      { compte: "411", debit: 0, credit: montant }
    ]);
    await logActivite(state.company.id, "Comptabilité", `Règlement ${fmt(montant)} (${mode}) sur ${f.facNum}`);
    closeModal();
    toast("Règlement enregistré.");
    await loadAll();
    renderShell();
    renderFactures(document.getElementById("content"));
  });
};

window.__printFac = (facId) => {
  const f = state.data.factures.find((x) => x.id === facId);
  const st = state.company.docStyle || {};
  if (!f) return;
  openModal(`
    <div style="border-bottom:2px solid ${st.couleur || "#1d63ed"};padding-bottom:10px;margin-bottom:12px;display:flex;justify-content:space-between;">
      <div>
        ${st.logo ? `<img src="${st.logo}" style="max-height:48px;display:block;margin-bottom:6px;" />` : ""}
        <strong>${st.nom || state.company.nom}</strong><br><small>${st.adresse || ""} • ${st.telephone || ""}</small>
      </div>
      <div style="text-align:right;"><strong>${f.facNum}</strong><br><small>${f.date}</small></div>
    </div>
    <p><strong>Client :</strong> ${f.clientNom}</p>
    <p>HT : ${fmt(f.ht)} • TVA : ${fmt(f.tva)} • <strong>TTC : ${fmt(f.ttc)}</strong></p>
    <p>Payé : ${fmt(f.paye)} • Reste : ${fmt(f.reste)}</p>
    <p style="margin-top:14px;color:var(--muted);font-size:0.84rem;">${st.mentions || ""}</p>
    <div class="no-print" style="margin-top:14px;display:flex;gap:8px;">
      <button class="btn btn-primary" onclick="window.print()">Imprimer</button>
      <button class="btn btn-outline" onclick="window.__closeModal()">Fermer</button>
    </div>
  `);
};

// JOURNAL SYSCOHADA
function renderJournal(el) {
  const d = state.data.journal.reduce((s, r) => s + Number(r.totalDebit || 0), 0);
  const c = state.data.journal.reduce((s, r) => s + Number(r.totalCredit || 0), 0);
  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><small>Total Débits</small><strong>${fmt(d)}</strong></div>
      <div class="kpi"><small>Total Crédits</small><strong>${fmt(c)}</strong></div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Pièce</th><th>Libellé</th><th>Comptes</th><th>Montant</th></tr></thead>
          <tbody>
            ${state.data.journal.map((r) => `
              <tr>
                <td>${r.date}</td>
                <td><strong>${r.piece}</strong></td>
                <td>${r.libelle}</td>
                <td>${(r.lignes || []).map((l) => `${l.compte} (${l.debit ? "D" : "C"})`).join(", ")}</td>
                <td>${fmt(r.totalDebit)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// RAPPORTS
function renderRapports(el) {
  renderDashboard(el);
}

// MODÈLE FACTURES / BONS
function renderDocuments(el) {
  const st = state.company.docStyle || {};
  el.innerHTML = `
    <div class="card">
      <div class="card-head"><div class="card-title">Personnaliser factures &amp; bons</div></div>
      <form id="docForm" class="grid-form">
        <input name="nom" value="${st.nom || state.company.nom || ""}" placeholder="Nom commercial" required />
        <input name="adresse" value="${st.adresse || ""}" placeholder="Adresse" />
        <input name="telephone" value="${st.telephone || ""}" placeholder="Téléphone" />
        <input name="email" value="${st.email || ""}" placeholder="E-mail" />
        <input name="logo" value="${st.logo || ""}" placeholder="Lien logo (URL)" />
        <input name="couleur" type="color" value="${st.couleur || "#1d63ed"}" />
        <input name="mentions" value="${st.mentions || ""}" placeholder="Mentions légales" />
        <button class="btn btn-primary" type="submit">Enregistrer</button>
      </form>
    </div>
  `;
  document.getElementById("docForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const docStyle = {
      nom: f.get("nom").trim(),
      adresse: (f.get("adresse") || "").trim(),
      telephone: (f.get("telephone") || "").trim(),
      email: normEmail(f.get("email")),
      logo: (f.get("logo") || "").trim(),
      couleur: f.get("couleur") || "#1d63ed",
      mentions: (f.get("mentions") || "").trim()
    };
    await updateDoc(doc(db, "entreprises", state.company.id), { docStyle });
    state.company.docStyle = docStyle;
    applyThemeColor(docStyle.couleur);
    toast("Modèle enregistré.");
  });
}

// PARAMÈTRES UTILISATEUR (nom, photo, couleur, mot de passe)
function renderParametres(el) {
  const p = state.profile;
  el.innerHTML = `
    <div class="card">
      <div class="card-head"><div class="card-title">Mes paramètres</div></div>
      <form id="profForm" class="grid-form">
        <input name="nom" value="${p.nom || ""}" placeholder="Nom" required />
        <input name="photo" value="${p.photo || ""}" placeholder="Lien photo (URL)" />
        <input name="couleur" type="color" value="${p.couleur || "#1d63ed"}" />
        <button class="btn btn-primary" type="submit">Enregistrer profil</button>
      </form>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Changer mon mot de passe</div></div>
      <form id="passForm" class="grid-form">
        <input name="currentPass" type="password" placeholder="Mot de passe actuel" required />
        <input name="newPass" type="password" minlength="6" placeholder="Nouveau mot de passe" required />
        <button class="btn btn-ok" type="submit">Mettre à jour</button>
      </form>
    </div>
  `;

  document.getElementById("profForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const nom = f.get("nom").trim();
    const photo = (f.get("photo") || "").trim();
    const couleur = f.get("couleur") || "#1d63ed";
    await updateDoc(doc(db, "utilisateurs", state.user.uid), { nom, photo, couleur });
    state.profile = { ...state.profile, nom, photo, couleur };
    applyThemeColor(couleur);
    renderShell();
    toast("Profil mis à jour.");
  });

  document.getElementById("passForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const currentPass = f.get("currentPass");
    const newPass = f.get("newPass");
    try {
      const cred = EmailAuthProvider.credential(normEmail(state.user.email), currentPass);
      await reauthenticateWithCredential(state.user, cred);
      await updatePassword(state.user, newPass);
      await updateDoc(doc(db, "utilisateurs", state.user.uid), { mdp: newPass });
      e.target.reset();
      toast("Mot de passe modifié.");
    } catch (err) {
      toast(`Échec : ${err.code || err.message}`);
    }
  });
}
