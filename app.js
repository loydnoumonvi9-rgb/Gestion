import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updatePassword,
  signOut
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
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyD8tlfUccKrsu0O5a502_ZmEJMlRPcXxI0",
  authDomain: "gestion-aa07d.firebaseapp.com",
  projectId: "gestion-aa07d",
  storageBucket: "gestion-aa07d.firebasestorage.app",
  messagingSenderId: "977602852892",
  appId: "1:977602852892:web:e494733ec50cf9466a07d9"
};

const SUPER_ADMIN_UID = "BN7dLcPSsQS7Bz5ZtTwujLAgWbC2";
const TVA_RATE = 0.18;
const PACKS = {
  "5000": { label: "Pack Essentiel", prix: 5000 },
  "15000": { label: "Pack PME", prix: 15000 },
  "25000": { label: "Pack Entreprise", prix: 25000 }
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Service Worker (réseau d'abord)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// PWA install prompt (masqué une fois installé)
let deferredPrompt = null;
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

function syncInstallButtons() {
  const hide = isStandalone() || !deferredPrompt;
  document.getElementById("installBtnLogin")?.classList.toggle("hidden", hide);
  document.getElementById("installBtnTop")?.classList.toggle("hidden", hide);
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  syncInstallButtons();
});

window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  syncInstallButtons();
  toast("Gestion est installée.");
});

async function triggerInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice.catch(() => {});
  deferredPrompt = null;
  syncInstallButtons();
}

document.getElementById("installBtnLogin")?.addEventListener("click", triggerInstall);
document.getElementById("installBtnTop")?.addEventListener("click", triggerInstall);
syncInstallButtons();

// État global
const state = {
  user: null,
  profile: null,
  company: null,
  isSuperAdmin: false,
  route: "dashboard",
  search: "",
  stockWizard: { step: 1, count: 3, names: [], items: [] },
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

let authErrorSticky = "";
let authBusy = false;

const fmtFCFA = (n) => `${Math.round(Number(n || 0)).toLocaleString("fr-FR")} FCFA`;
const today = () => new Date().toISOString().slice(0, 10);
const normEmail = (v) => String(v || "").trim().toLowerCase();
const genCode = (prefix) => `${prefix}-${Math.floor(100000 + Math.random() * 900000)}`;

function esc(s = "") {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = String(msg ?? "");
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3400);
}

function setAuthError(msg) {
  authErrorSticky = String(msg || "");
  const box = document.getElementById("loginError");
  if (!box) return;
  if (authErrorSticky) {
    box.textContent = authErrorSticky;
    box.classList.remove("hidden");
  } else {
    box.textContent = "";
    box.classList.add("hidden");
  }
}

function openModal(html) {
  const box = document.getElementById("modalBox");
  box.innerHTML = html;
  document.getElementById("modalBg").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modalBg").classList.add("hidden");
  document.getElementById("modalBox").innerHTML = "";
}

document.getElementById("modalBg").addEventListener("click", (e) => {
  if (e.target.id === "modalBg") closeModal();
});

// Création d'un compte Auth secondaire sans déconnecter la session courante
async function createAuthAccount(email, password) {
  const secondaryApp = initializeApp(firebaseConfig, `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, normEmail(email), password);
    await signOut(secondaryAuth);
    return cred.user.uid;
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

// Connexion
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  setAuthError("");
  const btn = document.getElementById("loginBtn");
  const email = normEmail(document.getElementById("loginEmail").value);
  const password = document.getElementById("loginPassword").value;

  if (!email || !password) {
    setAuthError("Saisissez votre e-mail et votre mot de passe.");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Connexion...";
  authBusy = true;

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    const map = {
      "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
      "auth/user-not-found": "Compte introuvable.",
      "auth/wrong-password": "Mot de passe incorrect.",
      "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard."
    };
    setAuthError(map[err?.code] || err?.message || "Connexion refusée.");
    authBusy = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "Se connecter";
  }
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  setAuthError("");
  await signOut(auth);
});

document.getElementById("burgerBtn").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
});

// Helpers Firestore sécurisés
async function safeGetDocs(colRef, label) {
  try {
    const snap = await getDocs(colRef);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    throw new Error(`[${label}] ${err?.message || err}`);
  }
}

async function loadSub(cid, name) {
  return safeGetDocs(collection(db, "entreprises", cid, name), name);
}

// Écoute de session Firebase Auth
onAuthStateChanged(auth, async (user) => {
  const loginView = document.getElementById("loginView");
  const appShell = document.getElementById("appShell");

  if (!user) {
    state.user = null;
    state.profile = null;
    state.company = null;
    state.isSuperAdmin = false;
    authBusy = false;
    appShell.classList.add("hidden");
    loginView.classList.remove("hidden");
    if (authErrorSticky) setAuthError(authErrorSticky);
    syncInstallButtons();
    return;
  }

  try {
    const isSuper = user.uid === SUPER_ADMIN_UID;
    const userRef = doc(db, "utilisateurs", user.uid);
    let pSnap = await getDoc(userRef);

    if (isSuper && !pSnap.exists()) {
      const superProfile = {
        nom: "Super Admin",
        email: normEmail(user.email || ""),
        role: "super_admin",
        actif: true,
        createdAt: serverTimestamp()
      };
      await setDoc(userRef, superProfile, { merge: true });
      pSnap = await getDoc(userRef);
    }

    if (!isSuper && !pSnap.exists()) {
      setAuthError("Profil introuvable dans Firestore. Contactez l'administrateur.");
      await signOut(auth);
      return;
    }

    const profile = pSnap.exists()
      ? { id: pSnap.id, ...pSnap.data() }
      : { id: user.uid, nom: "Super Admin", email: user.email || "", role: "super_admin", actif: true };

    if (!isSuper && profile.actif === false) {
      setAuthError("Votre compte est désactivé.");
      await signOut(auth);
      return;
    }

    let company = null;
    if (!isSuper) {
      if (!profile.entrepriseId) {
        setAuthError("Aucune entreprise associée à ce profil.");
        await signOut(auth);
        return;
      }
      const cSnap = await getDoc(doc(db, "entreprises", profile.entrepriseId));
      if (!cSnap.exists()) {
        setAuthError("Entreprise ou boutique introuvable.");
        await signOut(auth);
        return;
      }
      company = { id: cSnap.id, ...cSnap.data() };
      if (company.statut === "bloque") {
        setAuthError("Accès suspendu : abonnement en attente ou bloqué.");
        await signOut(auth);
        return;
      }
    }

    state.user = user;
    state.profile = profile;
    state.company = company;
    state.isSuperAdmin = isSuper;
    state.route = isSuper ? "super_entreprises" : "dashboard";
    authErrorSticky = "";
    authBusy = false;

    setAuthError("");
    loginView.classList.add("hidden");
    appShell.classList.remove("hidden");

    await loadAll();
    renderShell();
    renderRoute();
  } catch (err) {
    setAuthError(err?.message || "Erreur de chargement du profil.");
    await signOut(auth).catch(() => {});
  } finally {
    authBusy = false;
  }
});

async function loadAll() {
  if (state.isSuperAdmin) {
    const [entreprises, utilisateurs] = await Promise.all([
      safeGetDocs(collection(db, "entreprises"), "entreprises"),
      safeGetDocs(collection(db, "utilisateurs"), "utilisateurs")
    ]);
    state.data.entreprises = entreprises || [];
    state.data.utilisateurs = utilisateurs || [];
    return;
  }

  const cid = state.company?.id;
  if (!cid) throw new Error("Identifiant d'entreprise manquant.");

  const [uSnap, departements, clients, produits, commandes, factures, encaissements, journal, activites] =
    await Promise.all([
      getDocs(query(collection(db, "utilisateurs"), where("entrepriseId", "==", cid))),
      loadSub(cid, "departements"),
      loadSub(cid, "clients"),
      loadSub(cid, "produits"),
      loadSub(cid, "commandes"),
      loadSub(cid, "factures"),
      loadSub(cid, "encaissements"),
      loadSub(cid, "journal"),
      loadSub(cid, "activites")
    ]);

  state.data.utilisateurs = uSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.data.departements = departements || [];
  state.data.clients = clients || [];
  state.data.produits = produits || [];
  state.data.commandes = commandes || [];
  state.data.factures = factures || [];
  state.data.encaissements = encaissements || [];
  state.data.journal = journal || [];
  state.data.activites = activites || [];
}

async function logActivite(cid, departement, texte) {
  await addDoc(collection(db, "entreprises", cid, "activites"), {
    departement,
    texte,
    auteur: state.profile?.nom || state.user?.email || "Utilisateur",
    date: new Date().toLocaleString("fr-FR"),
    createdAt: serverTimestamp()
  });
}

async function addJournal(cid, piece, libelle, lignes) {
  const totalDebit = lignes.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCredit = lignes.reduce((s, l) => s + Number(l.credit || 0), 0);
  if (totalDebit !== totalCredit) throw new Error("Écriture SYSCOHADA déséquilibrée.");
  await addDoc(collection(db, "entreprises", cid, "journal"), {
    date: today(),
    piece,
    libelle,
    lignes,
    totalDebit,
    totalCredit,
    createdAt: serverTimestamp()
  });
}

// Navigation & Coque
function getNavItems() {
  if (state.isSuperAdmin) {
    return [
      { id: "super_entreprises", label: "Entreprises & Boutiques" },
      { id: "super_stats", label: "Revenus & Packs" },
      { id: "profil", label: "Mon profil" }
    ];
  }

  const role = state.profile?.role;
  const isBoutique = state.company?.type === "boutique";
  const pendingMag = (state.data.commandes || []).filter((c) => c.statut === "en_attente_magasin").length;
  const pendingFac = (state.data.commandes || []).filter((c) => c.statut === "valide_magasin" && !c.factureGeneree).length;

  if (isBoutique) {
    return [
      { id: "dashboard", label: "Tableau de bord" },
      { id: "boutique_ops", label: "Boutique (Tout-en-un)", badge: pendingMag + pendingFac },
      { id: "journal", label: "Journal SYSCOHADA" },
      { id: "style_doc", label: "Modèle Factures / Bons" },
      { id: "profil", label: "Mon profil" }
    ];
  }

  const items = [{ id: "dashboard", label: "Tableau de bord" }];
  if (role === "patron" || role === "commercial") items.push({ id: "commercial", label: "Commercial" });
  if (role === "patron" || role === "magasinier") items.push({ id: "magasin", label: "Magasin", badge: pendingMag });
  if (role === "patron" || role === "comptable") items.push({ id: "comptabilite", label: "Comptabilité", badge: pendingFac });
  if (role === "patron") {
    items.push({ id: "equipe", label: "Départements & Équipe" });
    items.push({ id: "style_doc", label: "Modèle Factures / Bons" });
  }
  items.push({ id: "profil", label: "Mon profil" });
  return items;
}

function renderShell() {
  const p = state.profile || {};
  document.getElementById("orgBadge").textContent = state.isSuperAdmin
    ? "Super Admin"
    : `${state.company?.nom || "Gestion"} • ${state.company?.type === "boutique" ? "Boutique" : "Entreprise"}`;
  document.getElementById("userName").textContent = p.nom || state.user?.email || "Utilisateur";
  document.getElementById("userRole").textContent = state.isSuperAdmin ? "Super Admin" : p.role || "Membre";

  const av = document.getElementById("userAvatar");
  if (p.photo) {
    av.src = p.photo;
    av.classList.remove("hidden");
  } else {
    av.classList.add("hidden");
  }

  const nav = document.getElementById("navList");
  nav.innerHTML = "";
  for (const it of getNavItems()) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `nav-btn ${state.route === it.id ? "active" : ""}`;
    btn.innerHTML = `<span>${esc(it.label)}</span>${it.badge ? `<span class="notif">${it.badge}</span>` : ""}`;
    btn.onclick = () => {
      state.route = it.id;
      document.getElementById("sidebar").classList.remove("open");
      renderShell();
      renderRoute();
    };
    nav.appendChild(btn);
  }
}

function renderRoute() {
  const el = document.getElementById("content");
  el.classList.remove("anim-enter");
  void el.offsetWidth;
  el.classList.add("anim-enter");

  const titles = {
    super_entreprises: "Entreprises & Boutiques",
    super_stats: "Revenus & Packs",
    dashboard: "Tableau de bord",
    boutique_ops: "Boutique (Tout-en-un)",
    commercial: "Département Commercial",
    magasin: "Département Magasin",
    comptabilite: "Département Comptabilité",
    journal: "Journal SYSCOHADA",
    equipe: "Départements & Équipe",
    style_doc: "Modèle Factures / Bons",
    profil: "Mon profil"
  };
  document.getElementById("pageTitle").textContent = titles[state.route] || "Gestion";

  try {
    if (state.route === "super_entreprises") return renderSuperEntreprises(el);
    if (state.route === "super_stats") return renderSuperStats(el);
    if (state.route === "dashboard") return renderDashboard(el);
    if (state.route === "boutique_ops") return renderBoutiqueOps(el);
    if (state.route === "commercial") return renderCommercial(el);
    if (state.route === "magasin") return renderMagasin(el);
    if (state.route === "comptabilite") return renderComptabilite(el);
    if (state.route === "journal") return renderJournal(el);
    if (state.route === "equipe") return renderEquipe(el);
    if (state.route === "style_doc") return renderStyleDoc(el);
    if (state.route === "profil") return renderProfil(el);
  } catch (err) {
    el.innerHTML = `<div class="card"><div class="auth-err">${esc(err?.message || "Erreur d'affichage.")}</div></div>`;
  }
}

// SUPER ADMIN
function renderSuperEntreprises(el) {
  const list = state.data.entreprises || [];
  const actifs = list.filter((x) => x.statut !== "bloque").length;
  const mrr = list.filter((x) => x.statut !== "bloque").reduce((s, x) => s + Number(x.pack || 0), 0);

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><small>Comptes créés</small><strong>${list.length}</strong></div>
      <div class="kpi"><small>Comptes actifs</small><strong>${actifs}</strong></div>
      <div class="kpi"><small>Revenu mensuel estimé</small><strong>${fmtFCFA(mrr)}</strong></div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Créer une Entreprise ou une Boutique</div></div>
      <form id="createOrgForm" class="grid-form">
        <input name="nom" placeholder="Nom de l'entreprise ou boutique" required />
        <select name="type">
          <option value="entreprise">Entreprise (multi-départements)</option>
          <option value="boutique">Boutique (tout-en-un)</option>
        </select>
        <select name="pack">
          <option value="5000">5 000 FCFA / mois</option>
          <option value="15000">15 000 FCFA / mois</option>
          <option value="25000">25 000 FCFA / mois</option>
        </select>
        <input name="patronNom" placeholder="Nom du responsable / patron" required />
        <input name="email" type="email" placeholder="E-mail de connexion" required />
        <input name="password" type="password" minlength="6" placeholder="Mot de passe initial" required />
        <button class="btn btn-primary" type="submit">Créer le compte</button>
      </form>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Liste des comptes clients</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nom</th><th>Type</th><th>Pack</th><th>E-mail</th><th>Statut</th><th>Actions</th></tr></thead>
          <tbody>
            ${list.length ? list.map((c) => `
              <tr>
                <td><strong>${esc(c.nom)}</strong></td>
                <td>${esc(c.type)}</td>
                <td>${fmtFCFA(c.pack)}</td>
                <td>${esc(c.email || "")}</td>
                <td><span class="badge ${c.statut === "bloque" ? "b-err" : "b-ok"}">${c.statut === "bloque" ? "Bloqué" : "Actif"}</span></td>
                <td>
                  <button class="btn btn-sm btn-warn" data-toggle-org="${c.id}">${c.statut === "bloque" ? "Réactiver" : "Bloquer"}</button>
                  <button class="btn btn-sm btn-err" data-del-org="${c.id}">Supprimer</button>
                </td>
              </tr>
            `).join("") : `<tr><td colspan="6" style="color:var(--muted);">Aucun compte client pour le moment.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("createOrgForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    try {
      const email = normEmail(f.get("email"));
      const password = String(f.get("password"));
      const type = String(f.get("type"));
      const uid = await createAuthAccount(email, password);

      const orgRef = await addDoc(collection(db, "entreprises"), {
        nom: String(f.get("nom")).trim(),
        type,
        pack: Number(f.get("pack")),
        email,
        statut: "actif",
        docStyle: { nom: String(f.get("nom")).trim(), couleur: "#1d63ed", adresse: "", telephone: "", mentions: "" },
        createdAt: serverTimestamp()
      });

      await setDoc(doc(db, "utilisateurs", uid), {
        nom: String(f.get("patronNom")).trim(),
        email,
        role: "patron",
        departement: type === "boutique" ? "Boutique" : "Direction",
        entrepriseId: orgRef.id,
        actif: true,
        createdAt: serverTimestamp()
      });

      if (type === "entreprise") {
        for (const dep of ["Commercial", "Magasin", "Comptabilité"]) {
          await addDoc(collection(db, "entreprises", orgRef.id, "departements"), { nom: dep });
        }
      }

      toast("Compte créé avec succès.");
      await loadAll();
      renderSuperEntreprises(el);
    } catch (err) {
      toast(err?.message || "Erreur création.");
    } finally {
      btn.disabled = false;
    }
  });

  el.querySelectorAll("[data-toggle-org]").forEach((btn) => {
    btn.onclick = async () => {
      const org = list.find((x) => x.id === btn.dataset.toggleOrg);
      if (!org) return;
      const next = org.statut === "bloque" ? "actif" : "bloque";
      await updateDoc(doc(db, "entreprises", org.id), { statut: next });
      toast(next === "bloque" ? "Compte bloqué." : "Compte réactivé.");
      await loadAll();
      renderSuperEntreprises(el);
    };
  });

  el.querySelectorAll("[data-del-org]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Supprimer les données Firestore de ce compte ? (Les comptes Auth devront aussi être retirés dans la console Firebase Auth.)")) return;
      const cid = btn.dataset.delOrg;
      const users = (state.data.utilisateurs || []).filter((u) => u.entrepriseId === cid);
      for (const u of users) await deleteDoc(doc(db, "utilisateurs", u.id));
      for (const sub of ["departements", "clients", "produits", "commandes", "factures", "encaissements", "journal", "activites"]) {
        const docs = await loadSub(cid, sub);
        for (const d of docs) await deleteDoc(doc(db, "entreprises", cid, sub, d.id));
      }
      await deleteDoc(doc(db, "entreprises", cid));
      toast("Données supprimées.");
      await loadAll();
      renderSuperEntreprises(el);
    };
  });
}

function renderSuperStats(el) {
  const list = state.data.entreprises || [];
  const byPack = ["5000", "15000", "25000"].map((p) => ({
    label: PACKS[p].label,
    total: list.filter((x) => String(x.pack) === p && x.statut !== "bloque").reduce((s, x) => s + Number(x.pack || 0), 0)
  }));
  const max = Math.max(1, ...byPack.map((x) => x.total));

  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:12px;">Répartition mensuelle par pack (FCFA)</div>
      ${byPack.map((b) => `
        <div class="bar-row">
          <span>${esc(b.label)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((b.total / max) * 100)}%"></div></div>
          <strong>${fmtFCFA(b.total)}</strong>
        </div>
      `).join("")}
    </div>
  `;
}

// TABLEAU DE BORD CLIENT
function renderDashboard(el) {
  const { produits = [], commandes = [], factures = [], activites = [], clients = [] } = state.data;
  const caTTC = factures.reduce((s, f) => s + Number(f.ttc || 0), 0);
  const creances = factures.reduce((s, f) => s + Number(f.reste || 0), 0);
  const tva = factures.reduce((s, f) => s + Number(f.tva || 0), 0);
  const stockVal = produits.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prix || 0), 0);

  const topClients = clients
    .map((c) => ({
      nom: c.nom,
      total: factures.filter((f) => f.clientId === c.id).reduce((s, f) => s + Number(f.ttc || 0), 0)
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  const maxClient = Math.max(1, ...topClients.map((x) => x.total));

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><small>Ventes TTC</small><strong>${fmtFCFA(caTTC)}</strong></div>
      <div class="kpi"><small>Créances clients</small><strong>${fmtFCFA(creances)}</strong></div>
      <div class="kpi"><small>Valeur du stock</small><strong>${fmtFCFA(stockVal)}</strong></div>
      <div class="kpi"><small>TVA (443)</small><strong>${fmtFCFA(tva)}</strong></div>
    </div>

    <div class="card">
      <div class="card-title" style="margin-bottom:12px;">Classement des clients (FCFA)</div>
      ${topClients.length ? topClients.map((c) => `
        <div class="bar-row">
          <span>${esc(c.nom)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.total / maxClient) * 100)}%"></div></div>
          <strong>${fmtFCFA(c.total)}</strong>
        </div>
      `).join("") : `<p style="color:var(--muted);">Aucune vente enregistrée.</p>`}
    </div>

    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Activités récentes (${commandes.length} bons)</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Département</th><th>Activité</th><th>Auteur</th></tr></thead>
          <tbody>
            ${activites.slice().reverse().slice(0, 15).map((a) => `
              <tr>
                <td>${esc(a.date || "")}</td>
                <td><span class="badge b-info">${esc(a.departement || "")}</span></td>
                <td>${esc(a.texte || "")}</td>
                <td>${esc(a.auteur || "")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// COMMERCIAL
function renderCommercial(el, embedded = false) {
  const cid = state.company.id;
  const { clients = [], produits = [], commandes = [] } = state.data;
  const q = String(state.search || "").trim().toLowerCase();
  const filtered = commandes.filter(
    (c) => !q || String(c.bonNum || "").toLowerCase().includes(q) || String(c.clientNom || "").toLowerCase().includes(q)
  );

  const html = `
    <div class="card">
      <div class="card-head"><div class="card-title">Nouveau client</div></div>
      <form id="clientForm" class="grid-form">
        <input name="nom" placeholder="Nom du client" required />
        <input name="telephone" placeholder="Téléphone" />
        <select name="assujettiTVA">
          <option value="true">TVA 18% : Oui</option>
          <option value="false">TVA 18% : Non</option>
        </select>
        <button class="btn btn-primary" type="submit">Ajouter client</button>
      </form>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Nouvelle commande → Bon d'enlèvement (BON-xxxxxx)</div></div>
      <form id="cmdForm" class="grid-form">
        <select name="clientId" required>
          <option value="">Client...</option>
          ${clients.map((c) => `<option value="${c.id}">${esc(c.nom)} (${c.assujettiTVA ? "TVA 18%" : "Sans TVA"})</option>`).join("")}
        </select>
        <select name="prodId" required>
          <option value="">Produit...</option>
          ${produits.map((p) => `<option value="${p.id}">${esc(p.nom)} — Stock: ${Number(p.qte || 0)} (${fmtFCFA(p.prix)})</option>`).join("")}
        </select>
        <input name="qte" type="number" min="1" value="1" required />
        <button class="btn btn-ok" type="submit">Générer BON</button>
      </form>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">Suivi des bons</div>
        <input id="searchBon" placeholder="Rechercher BON-xxxxxx ou client" value="${esc(state.search)}" style="max-width:250px;" />
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th>HT</th><th>Statut</th><th>Action</th></tr></thead>
          <tbody>
            ${filtered.map((c) => `
              <tr>
                <td><strong>${esc(c.bonNum)}</strong></td>
                <td>${esc(c.clientNom)}</td>
                <td>${esc(c.prodNom)}</td>
                <td>${Number(c.qte || 0)}</td>
                <td>${fmtFCFA(c.ht)}</td>
                <td><span class="badge ${c.statut === "valide_magasin" ? "b-ok" : "b-warn"}">${esc(c.statut)}</span></td>
                <td><button class="btn btn-sm btn-outline" data-print-bon="${c.id}">Imprimer</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (embedded) el.innerHTML += html;
  else el.innerHTML = html;

  el.querySelector("#searchBon")?.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderRoute();
  });

  el.querySelector("#clientForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await addDoc(collection(db, "entreprises", cid, "clients"), {
      nom: String(f.get("nom")).trim(),
      telephone: String(f.get("telephone") || "").trim(),
      assujettiTVA: f.get("assujettiTVA") === "true"
    });
    await logActivite(cid, "Commercial", `Client ajouté : ${f.get("nom")}`);
    toast("Client enregistré.");
    await loadAll();
    renderRoute();
  });

  el.querySelector("#cmdForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const client = clients.find((x) => x.id === f.get("clientId"));
    const prod = produits.find((x) => x.id === f.get("prodId"));
    const qte = Number(f.get("qte") || 0);
    if (!client || !prod || qte <= 0) return;
    if (Number(prod.qte || 0) < qte) {
      toast(`Stock insuffisant (${prod.qte} disponible).`);
      return;
    }
    const bonNum = genCode("BON");
    await addDoc(collection(db, "entreprises", cid, "commandes"), {
      bonNum,
      date: today(),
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
    await logActivite(cid, "Commercial", `Bon ${bonNum} créé (${qte} ${prod.nom})`);
    toast(`Bon ${bonNum} envoyé au Magasin.`);
    await loadAll();
    renderShell();
    renderRoute();
  });

  el.querySelectorAll("[data-print-bon]").forEach((btn) => {
    btn.onclick = () => {
      const c = commandes.find((x) => x.id === btn.dataset.printBon);
      if (!c) return;
      const st = state.company?.docStyle || {};
      openModal(`
        <h3>${esc(st.nom || state.company.nom)} — ${esc(c.bonNum)}</h3>
        <p>Date : ${esc(c.date)} • Client : <strong>${esc(c.clientNom)}</strong></p>
        <p>Article : ${esc(c.prodNom)} • Qté : ${Number(c.qte)} • HT : <strong>${fmtFCFA(c.ht)}</strong></p>
        <p style="color:var(--muted);margin-top:10px;">${esc(st.mentions || "")}</p>
        <div class="no-print" style="margin-top:14px;display:flex;gap:8px;">
          <button class="btn btn-primary" onclick="window.print()">Imprimer</button>
          <button class="btn btn-outline" id="closeM">Fermer</button>
        </div>
      `);
      document.getElementById("closeM").onclick = closeModal;
    };
  });
}

// MAGASIN
function renderMagasin(el, embedded = false) {
  const cid = state.company.id;
  const { produits = [], commandes = [] } = state.data;
  const pending = commandes.filter((c) => c.statut === "en_attente_magasin");
  const w = state.stockWizard;

  const html = `
    <div class="card">
      <div class="card-head"><div class="card-title">Bons en attente de validation stock (transaction unique)</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th>Stock</th><th>Action</th></tr></thead>
          <tbody>
            ${pending.length ? pending.map((c) => {
              const p = produits.find((x) => x.id === c.prodId);
              return `<tr>
                <td><strong>${esc(c.bonNum)}</strong></td>
                <td>${esc(c.clientNom)}</td>
                <td>${esc(c.prodNom)}</td>
                <td>${Number(c.qte)}</td>
                <td>${Number(p?.qte || 0)}</td>
                <td><button class="btn btn-sm btn-ok" data-val-bon="${c.id}">Valider sortie stock</button></td>
              </tr>`;
            }).join("") : `<tr><td colspan="6" style="color:var(--muted);">Aucun bon en attente.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Nouvel stock / Entrée stock de départ (Étape ${w.step}/3)</div></div>
      <div id="wizBox"></div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Catalogue &amp; stock</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Produit</th><th>Qté</th><th>Prix</th><th>Seuil</th><th>État</th><th>Action</th></tr></thead>
          <tbody>
            ${produits.map((p) => {
              const low = Number(p.qte || 0) <= Number(p.seuil || 5);
              return `<tr>
                <td><strong>${esc(p.nom)}</strong></td>
                <td>${Number(p.qte || 0)}</td>
                <td>${fmtFCFA(p.prix)}</td>
                <td>${Number(p.seuil || 5)}</td>
                <td><span class="badge ${low ? "b-warn" : "b-ok"}">${low ? "Stock faible" : "OK"}</span></td>
                <td><button class="btn btn-sm btn-err" data-del-p="${p.id}">Supprimer</button></td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (embedded) el.innerHTML += html;
  else el.innerHTML = html;

  el.querySelectorAll("[data-val-bon]").forEach((btn) => {
    btn.onclick = async () => {
      const cmd = commandes.find((x) => x.id === btn.dataset.valBon);
      if (!cmd) return;
      btn.disabled = true;
      try {
        await runTransaction(db, async (tx) => {
          const cRef = doc(db, "entreprises", cid, "commandes", cmd.id);
          const pRef = doc(db, "entreprises", cid, "produits", cmd.prodId);
          const [cSnap, pSnap] = await Promise.all([tx.get(cRef), tx.get(pRef)]);
          if (!cSnap.exists() || !pSnap.exists()) throw new Error("Introuvable.");
          if (cSnap.data().statut !== "en_attente_magasin") throw new Error("Déjà validé.");
          const next = Number(pSnap.data().qte || 0) - Number(cSnap.data().qte || 0);
          if (next < 0) throw new Error("Stock insuffisant.");
          tx.update(pRef, { qte: next });
          tx.update(cRef, { statut: "valide_magasin", valideLe: today() });
        });
        await logActivite(cid, "Magasin", `Sortie stock validée : ${cmd.bonNum}`);
        toast(`Bon ${cmd.bonNum} validé.`);
        await loadAll();
        renderShell();
        renderRoute();
      } catch (err) {
        toast(err?.message || "Erreur transaction.");
        btn.disabled = false;
      }
    };
  });

  const wiz = el.querySelector("#wizBox");
  if (w.step === 1) {
    wiz.innerHTML = `<div class="grid-form"><input id="wCount" type="number" min="1" max="30" value="${w.count}" /><button id="wNext1" class="btn btn-primary">Suivant</button></div>`;
    wiz.querySelector("#wNext1").onclick = () => {
      w.count = Math.max(1, Math.min(30, Number(wiz.querySelector("#wCount").value || 1)));
      w.names = Array.from({ length: w.count }, (_, i) => w.names[i] || "");
      w.step = 2;
      renderRoute();
    };
  } else if (w.step === 2) {
    wiz.innerHTML = `
      <div class="grid-form">${w.names.map((n, i) => `<input class="wName" value="${esc(n)}" placeholder="Produit ${i + 1}" />`).join("")}</div>
      <div style="margin-top:10px;display:flex;gap:8px;">
        <button id="wBack2" class="btn btn-outline">Retour</button>
        <button id="wNext2" class="btn btn-primary">Suivant</button>
      </div>`;
    wiz.querySelector("#wBack2").onclick = () => { w.step = 1; renderRoute(); };
    wiz.querySelector("#wNext2").onclick = () => {
      w.names = [...wiz.querySelectorAll(".wName")].map((inp, i) => inp.value.trim() || `Produit ${i + 1}`);
      w.items = w.names.map((nom, i) => ({ nom, qte: w.items[i]?.qte ?? 10, prix: w.items[i]?.prix ?? 1000, seuil: w.items[i]?.seuil ?? 5 }));
      w.step = 3;
      renderRoute();
    };
  } else {
    wiz.innerHTML = `
      <div class="table-wrap"><table><thead><tr><th>Produit</th><th>Qté</th><th>Prix</th><th>Seuil</th></tr></thead><tbody>
        ${w.items.map((it) => `<tr><td>${esc(it.nom)}</td><td><input class="wQte" type="number" min="0" value="${it.qte}" /></td><td><input class="wPrix" type="number" min="0" value="${it.prix}" /></td><td><input class="wSeuil" type="number" min="0" value="${it.seuil}" /></td></tr>`).join("")}
      </tbody></table></div>
      <div style="margin-top:10px;display:flex;gap:8px;">
        <button id="wBack3" class="btn btn-outline">Retour</button>
        <button id="wSave" class="btn btn-ok">Enregistrer</button>
      </div>`;
    wiz.querySelector("#wBack3").onclick = () => { w.step = 2; renderRoute(); };
    wiz.querySelector("#wSave").onclick = async () => {
      const qtes = [...wiz.querySelectorAll(".wQte")];
      const prixs = [...wiz.querySelectorAll(".wPrix")];
      const seuils = [...wiz.querySelectorAll(".wSeuil")];
      for (let i = 0; i < w.items.length; i++) {
        await addDoc(collection(db, "entreprises", cid, "produits"), {
          nom: w.items[i].nom,
          qte: Number(qtes[i].value || 0),
          prix: Number(prixs[i].value || 0),
          seuil: Number(seuils[i].value || 5)
        });
      }
      await logActivite(cid, "Magasin", `Stock de départ enregistré (${w.items.length} articles)`);
      state.stockWizard = { step: 1, count: 3, names: [], items: [] };
      toast("Stock enregistré.");
      await loadAll();
      renderRoute();
    };
  }

  el.querySelectorAll("[data-del-p]").forEach((btn) => {
    btn.onclick = async () => {
      await deleteDoc(doc(db, "entreprises", cid, "produits", btn.dataset.delP));
      toast("Article supprimé.");
      await loadAll();
      renderRoute();
    };
  });
}

// COMPTABILITÉ
function renderComptabilite(el, embedded = false) {
  const cid = state.company.id;
  const { commandes = [], factures = [], journal = [] } = state.data;
  const toInvoice = commandes.filter((c) => c.statut === "valide_magasin" && !c.factureGeneree);

  const html = `
    <div class="card">
      <div class="card-head"><div class="card-title">Bons validés à facturer (1 facture max / bon)</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Bon</th><th>Client</th><th>HT</th><th>TVA 18%</th><th>Action</th></tr></thead>
          <tbody>
            ${toInvoice.length ? toInvoice.map((b) => `
              <tr>
                <td><strong>${esc(b.bonNum)}</strong></td>
                <td>${esc(b.clientNom)}</td>
                <td>${fmtFCFA(b.ht)}</td>
                <td>${b.assujettiTVA ? "Oui" : "Non"}</td>
                <td><button class="btn btn-sm btn-primary" data-gen-fac="${b.id}">Générer facture</button></td>
              </tr>
            `).join("") : `<tr><td colspan="5" style="color:var(--muted);">Aucun bon à facturer.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Factures &amp; règlements</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Facture</th><th>Client</th><th>TTC</th><th>Reste</th><th>Action</th></tr></thead>
          <tbody>
            ${factures.map((f) => `
              <tr>
                <td><strong>${esc(f.facNum)}</strong></td>
                <td>${esc(f.clientNom)}</td>
                <td><strong>${fmtFCFA(f.ttc)}</strong></td>
                <td>${fmtFCFA(f.reste)}</td>
                <td>${Number(f.reste || 0) > 0 ? `<button class="btn btn-sm btn-ok" data-pay-fac="${f.id}">RÉGLER</button>` : `<span class="badge b-ok">Soldée</span>`}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Journal SYSCOHADA</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Pièce</th><th>Libellé</th><th>Montant</th></tr></thead>
          <tbody>
            ${journal.slice().reverse().map((r) => `
              <tr><td>${esc(r.date)}</td><td><strong>${esc(r.piece)}</strong></td><td>${esc(r.libelle)}</td><td>${fmtFCFA(r.totalDebit)}</td></tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (embedded) el.innerHTML += html;
  else el.innerHTML = html;

  el.querySelectorAll("[data-gen-fac]").forEach((btn) => {
    btn.onclick = async () => {
      const bon = commandes.find((x) => x.id === btn.dataset.genFac);
      if (!bon || bon.factureGeneree) return;
      btn.disabled = true;
      const ht = Number(bon.ht || 0);
      const tva = bon.assujettiTVA ? Math.round(ht * TVA_RATE) : 0;
      const ttc = ht + tva;
      const facNum = genCode("FAC");

      await addDoc(collection(db, "entreprises", cid, "factures"), {
        facNum, bonNum: bon.bonNum, date: today(), clientId: bon.clientId, clientNom: bon.clientNom,
        ht, tva, ttc, paye: 0, reste: ttc
      });
      const lignes = bon.assujettiTVA
        ? [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }, { compte: "443", debit: 0, credit: tva }]
        : [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }];
      await addJournal(cid, facNum, `Facture ${facNum} — ${bon.clientNom}`, lignes);
      await updateDoc(doc(db, "entreprises", cid, "commandes", bon.id), { factureGeneree: true });
      await logActivite(cid, "Comptabilité", `Facture ${facNum} générée`);
      toast(`Facture ${facNum} générée.`);
      await loadAll();
      renderShell();
      renderRoute();
    };
  });

  el.querySelectorAll("[data-pay-fac]").forEach((btn) => {
    btn.onclick = () => {
      const f = factures.find((x) => x.id === btn.dataset.payFac);
      if (!f) return;
      const max = Number(f.reste || 0);
      openModal(`
        <h3>Régler ${esc(f.facNum)} (Reste : ${fmtFCFA(max)})</h3>
        <form id="payForm" class="grid-form" style="margin-top:12px;">
          <input name="montant" type="number" min="1" max="${max}" value="${max}" required />
          <select name="mode">
            <option value="Espèces">Espèces (571)</option>
            <option value="Flooz">Flooz (521)</option>
            <option value="T-Money">T-Money (521)</option>
            <option value="Virement">Virement (521)</option>
          </select>
          <button class="btn btn-ok" type="submit">Encaisser</button>
        </form>
      `);
      document.getElementById("payForm").onsubmit = async (e) => {
        e.preventDefault();
        const form = new FormData(e.target);
        const montant = Math.min(max, Math.max(1, Number(form.get("montant") || 0)));
        const mode = String(form.get("mode"));
        const compte = mode === "Espèces" ? "571" : "521";

        await addDoc(collection(db, "entreprises", cid, "encaissements"), {
          facNum: f.facNum, clientNom: f.clientNom, mode, montant, date: today()
        });
        await updateDoc(doc(db, "entreprises", cid, "factures", f.id), {
          paye: Number(f.paye || 0) + montant,
          reste: Math.max(0, max - montant)
        });
        await addJournal(cid, `REG-${f.facNum}`, `Règlement ${mode} — ${f.facNum}`, [
          { compte, debit: montant, credit: 0 },
          { compte: "411", debit: 0, credit: montant }
        ]);
        await logActivite(cid, "Comptabilité", `Règlement ${fmtFCFA(montant)} (${mode}) sur ${f.facNum}`);
        closeModal();
        toast("Règlement enregistré.");
        await loadAll();
        renderRoute();
      };
    };
  });
}

function renderBoutiqueOps(el) {
  el.innerHTML = "";
  renderCommercial(el, true);
  renderMagasin(el, true);
  renderComptabilite(el, true);
}

function renderJournal(el) {
  renderComptabilite(el, false);
}

function renderEquipe(el) {
  const cid = state.company.id;
  const users = state.data.utilisateurs || [];
  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Ajouter un chef de département / membre</div>
      <form id="addMemberForm" class="grid-form">
        <input name="nom" placeholder="Nom complet" required />
        <input name="email" type="email" placeholder="E-mail" required />
        <input name="password" type="password" minlength="6" placeholder="Mot de passe" required />
        <select name="role">
          <option value="commercial">Commercial</option>
          <option value="magasinier">Magasinier</option>
          <option value="comptable">Comptable</option>
        </select>
        <button class="btn btn-primary" type="submit">Créer le membre</button>
      </form>
    </div>
    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Équipe (${users.length})</div>
      <div class="table-wrap">
        <table><thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Statut</th></tr></thead><tbody>
          ${users.map((u) => `<tr><td>${esc(u.nom)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${u.actif === false ? "Inactif" : "Actif"}</td></tr>`).join("")}
        </tbody></table>
      </div>
    </div>
  `;
  document.getElementById("addMemberForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const email = normEmail(f.get("email"));
    const role = String(f.get("role"));
    const uid = await createAuthAccount(email, String(f.get("password")));
    await setDoc(doc(db, "utilisateurs", uid), {
      nom: String(f.get("nom")).trim(),
      email,
      role,
      departement: role.charAt(0).toUpperCase() + role.slice(1),
      entrepriseId: cid,
      actif: true
    });
    toast("Membre ajouté.");
    await loadAll();
    renderEquipe(el);
  };
}

function renderStyleDoc(el) {
  const cid = state.company.id;
  const st = state.company.docStyle || {};
  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:12px;">Personnalisation des factures et bons</div>
      <form id="styleForm" class="grid-form">
        <input name="nom" value="${esc(st.nom || state.company.nom)}" placeholder="En-tête" />
        <input name="telephone" value="${esc(st.telephone || "")}" placeholder="Téléphone" />
        <input name="adresse" value="${esc(st.adresse || "")}" placeholder="Adresse (ex: Lomé, Togo)" />
        <input name="couleur" type="color" value="${esc(st.couleur || "#1d63ed")}" />
        <textarea name="mentions" placeholder="Mentions légales / pied de page">${esc(st.mentions || "")}</textarea>
        <button class="btn btn-primary" type="submit">Enregistrer</button>
      </form>
    </div>
  `;
  document.getElementById("styleForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const docStyle = {
      nom: String(f.get("nom")).trim(),
      telephone: String(f.get("telephone")).trim(),
      adresse: String(f.get("adresse")).trim(),
      couleur: String(f.get("couleur") || "#1d63ed"),
      mentions: String(f.get("mentions")).trim()
    };
    await updateDoc(doc(db, "entreprises", cid), { docStyle });
    state.company.docStyle = docStyle;
    toast("Modèle mis à jour.");
  };
}

function renderProfil(el) {
  const p = state.profile || {};
  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:12px;">Mon profil &amp; sécurité</div>
      <form id="profForm" class="grid-form">
        <input name="nom" value="${esc(p.nom || "")}" placeholder="Nom" required />
        <input name="photo" value="${esc(p.photo || "")}" placeholder="URL photo (optionnel)" />
        <button class="btn btn-primary" type="submit">Mettre à jour</button>
      </form>
      <form id="pwdForm" class="grid-form" style="margin-top:16px;">
        <input name="pwd" type="password" minlength="6" placeholder="Nouveau mot de passe" required />
        <button class="btn btn-outline" type="submit">Changer le mot de passe</button>
      </form>
    </div>
  `;
  document.getElementById("profForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await updateDoc(doc(db, "utilisateurs", state.user.uid), {
      nom: String(f.get("nom")).trim(),
      photo: String(f.get("photo") || "").trim()
    });
    state.profile.nom = String(f.get("nom")).trim();
    state.profile.photo = String(f.get("photo") || "").trim();
    renderShell();
    toast("Profil mis à jour.");
  };
  document.getElementById("pwdForm").onsubmit = async (e) => {
    e.preventDefault();
    const pwd = String(new FormData(e.target).get("pwd"));
    await updatePassword(state.user, pwd);
    toast("Mot de passe modifié.");
    e.target.reset();
  };
}
