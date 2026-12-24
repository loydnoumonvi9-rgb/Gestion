import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateEmail,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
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
const SUPER_ADMIN_EMAIL = "loydnoumonvi9@gmail.com";
const TVA_RATE = 0.18;
const PACKS = {
  "5000": { label: "Pack Essentiel", prix: 5000 },
  "15000": { label: "Pack PME", prix: 15000 },
  "25000": { label: "Pack Entreprise", prix: 25000 }
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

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

const state = {
  user: null,
  profile: null,
  company: null,
  isSuperAdmin: false,
  route: "dashboard",
  searchBon: "",
  searchFac: "",
  clientFilter: "",
  deptFilter: "all",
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

function applyThemeColor(color) {
  const c = /^#[0-9a-fA-F]{6}$/.test(color || "") ? color : "#1d63ed";
  document.documentElement.style.setProperty("--brand", c);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", c);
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

function printDocument(html) {
  const sheet = document.getElementById("printSheet");
  sheet.innerHTML = html;
  sheet.classList.remove("hidden");
  window.print();
  setTimeout(() => {
    sheet.classList.add("hidden");
    sheet.innerHTML = "";
  }, 400);
}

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

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  setAuthError("");
  const btn = document.getElementById("loginBtn");
  const email = normEmail(document.getElementById("loginEmail").value);
  const password = document.getElementById("loginPassword").value;
  if (!email || !password) return setAuthError("Saisissez votre e-mail et votre mot de passe.");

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
    setAuthError(map[err?.code] || err?.message || "Connexion refusée.");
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

onAuthStateChanged(auth, async (user) => {
  const loginView = document.getElementById("loginView");
  const appShell = document.getElementById("appShell");

  if (!user) {
    state.user = null;
    state.profile = null;
    state.company = null;
    state.isSuperAdmin = false;
    applyThemeColor("#1d63ed");
    appShell.classList.add("hidden");
    loginView.classList.remove("hidden");
    if (authErrorSticky) setAuthError(authErrorSticky);
    syncInstallButtons();
    return;
  }

  try {
    const userRef = doc(db, "utilisateurs", user.uid);
    let pSnap = await getDoc(userRef);
    const pData = pSnap.exists() ? pSnap.data() : null;

    const isSuper =
      user.uid === SUPER_ADMIN_UID ||
      normEmail(user.email || "") === SUPER_ADMIN_EMAIL ||
      pData?.role === "super_admin";

    if (isSuper && !pSnap.exists()) {
      await setDoc(userRef, {
        nom: "Super Admin",
        email: normEmail(user.email || SUPER_ADMIN_EMAIL),
        role: "super_admin",
        actif: true,
        createdAt: serverTimestamp()
      }, { merge: true });
      pSnap = await getDoc(userRef);
    }

    if (!isSuper && !pSnap.exists()) {
      setAuthError("Profil introuvable dans Firestore.");
      await signOut(auth);
      return;
    }

    const profile = pSnap.exists()
      ? { id: pSnap.id, ...pSnap.data() }
      : { id: user.uid, nom: "Super Admin", email: user.email || SUPER_ADMIN_EMAIL, role: "super_admin", actif: true };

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
        setAuthError("Accès suspendu : abonnement bloqué.");
        await signOut(auth);
        return;
      }
    }

    state.user = user;
    state.profile = profile;
    state.company = company;
    state.isSuperAdmin = isSuper;

    if (isSuper) {
      state.route = "super_entreprises";
    } else if (company?.type === "boutique") {
      state.route = "boutique_dashboard";
    } else if (profile.role === "commercial") {
      state.route = "commercial";
    } else if (profile.role === "magasinier") {
      state.route = "magasin";
    } else if (profile.role === "comptable") {
      state.route = "comptabilite";
    } else {
      state.route = "dashboard";
    }

    authErrorSticky = "";
    applyThemeColor(profile.themeColor || company?.docStyle?.couleur || "#1d63ed");
    setAuthError("");
    loginView.classList.add("hidden");
    appShell.classList.remove("hidden");

    await loadAll();
    renderShell();
    renderRoute();
  } catch (err) {
    setAuthError(err?.message || "Erreur de chargement.");
    await signOut(auth).catch(() => {});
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

  const cid = state.company.id;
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
  const debit = lignes.reduce((s, l) => s + Number(l.debit || 0), 0);
  const credit = lignes.reduce((s, l) => s + Number(l.credit || 0), 0);
  if (debit !== credit) throw new Error("Écriture SYSCOHADA déséquilibrée.");
  await addDoc(collection(db, "entreprises", cid, "journal"), {
    date: today(), piece, libelle, lignes, totalDebit: debit, totalCredit: credit, createdAt: serverTimestamp()
  });
}

function buildGrandLivre(journal = []) {
  const comptes = new Map();
  for (const r of journal) {
    for (const l of (r.lignes || [])) {
      const code = String(l.compte || "");
      const cur = comptes.get(code) || { compte: code, debit: 0, credit: 0, lignes: [] };
      const d = Number(l.debit || 0);
      const c = Number(l.credit || 0);
      cur.debit += d;
      cur.credit += c;
      cur.lignes.push({ date: r.date, piece: r.piece, libelle: r.libelle, debit: d, credit: c });
      comptes.set(code, cur);
    }
  }
  return [...comptes.values()].sort((a, b) => a.compte.localeCompare(b.compte));
}

function getNavItems() {
  if (state.isSuperAdmin) {
    return [
      { id: "super_entreprises", label: "Entreprises & Boutiques" },
      { id: "super_stats", label: "Revenus & Packs" },
      { id: "parametres", label: "Paramètres compte" }
    ];
  }

  const role = state.profile?.role;
  const isBoutique = state.company?.type === "boutique";
  const pendingMag = (state.data.commandes || []).filter((c) => c.statut === "en_attente_magasin").length;
  const pendingFac = (state.data.commandes || []).filter((c) => c.statut === "valide_magasin" && !c.factureGeneree).length;

  if (isBoutique) {
    return [
      { id: "boutique_dashboard", label: "Dashboard Boutique", badge: pendingMag + pendingFac },
      { id: "journal", label: "Journal & Grand Livre" },
      { id: "style_doc", label: "Factures & Bons" },
      { id: "parametres", label: "Paramètres" }
    ];
  }

  if (role === "commercial") {
    return [
      { id: "commercial", label: "Dashboard Commercial" },
      { id: "parametres", label: "Paramètres" }
    ];
  }
  if (role === "magasinier") {
    return [
      { id: "magasin", label: "Dashboard Magasin", badge: pendingMag },
      { id: "parametres", label: "Paramètres" }
    ];
  }
  if (role === "comptable") {
    return [
      { id: "comptabilite", label: "Dashboard Comptabilité", badge: pendingFac },
      { id: "parametres", label: "Paramètres" }
    ];
  }

  return [
    { id: "dashboard", label: "Supervision Patron" },
    { id: "equipe", label: "Départements & Responsables" },
    { id: "style_doc", label: "Factures & Bons" },
    { id: "parametres", label: "Paramètres" }
  ];
}

function renderShell() {
  const p = state.profile || {};
  document.getElementById("orgBadge").textContent = state.isSuperAdmin
    ? "Super Admin"
    : `${state.company?.nom || "Gestion"} • ${state.company?.type === "boutique" ? "Boutique" : "Entreprise"}`;
  document.getElementById("userName").textContent = p.nom || state.user?.email || "Utilisateur";
  document.getElementById("userRole").textContent = state.isSuperAdmin ? "Super Admin" : p.role || "Membre";

  const av = document.getElementById("userAvatar");
  if (p.photo) { av.src = p.photo; av.classList.remove("hidden"); }
  else { av.classList.add("hidden"); }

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
    dashboard: "Supervision Patron",
    boutique_dashboard: "Dashboard Boutique",
    commercial: "Dashboard Commercial",
    magasin: "Dashboard Magasin",
    comptabilite: "Dashboard Comptabilité",
    journal: "Journal & Grand Livre",
    equipe: "Départements & Responsables",
    style_doc: "Personnalisation Factures & Bons",
    parametres: "Paramètres & Connexion"
  };
  document.getElementById("pageTitle").textContent = titles[state.route] || "Gestion";

  if (state.route === "super_entreprises") return renderSuperEntreprises(el);
  if (state.route === "super_stats") return renderSuperStats(el);
  if (state.route === "dashboard") return renderDashboard(el);
  if (state.route === "boutique_dashboard") return renderBoutiqueDashboard(el);
  if (state.route === "commercial") return renderCommercial(el);
  if (state.route === "magasin") return renderMagasin(el);
  if (state.route === "comptabilite") return renderComptabilite(el);
  if (state.route === "journal") return renderJournal(el);
  if (state.route === "equipe") return renderEquipe(el);
  if (state.route === "style_doc") return renderStyleDoc(el);
  if (state.route === "parametres") return renderParametres(el);
}

function buildSalesChart(factures = []) {
  const map = new Map();
  for (const f of factures) {
    const d = f.date || today();
    map.set(d, (map.get(d) || 0) + Number(f.ttc || 0));
  }
  const pts = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-7);
  if (!pts.length) return `<p style="color:var(--muted);">Aucune vente sur la période.</p>`;
  const max = Math.max(1, ...pts.map(([, v]) => v));
  const w = 520, h = 170, pad = 26;
  const coords = pts.map(([date, val], i) => {
    const x = pad + (i * (w - pad * 2)) / Math.max(1, pts.length - 1);
    const y = h - pad - ((val / max) * (h - pad * 2));
    return { date, val, x, y };
  });
  const poly = coords.map((p) => `${p.x},${p.y}`).join(" ");
  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;">
      <polyline fill="none" stroke="var(--brand)" stroke-width="3" points="${poly}" />
      ${coords.map((p) => `
        <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="var(--brand)" />
        <text x="${p.x}" y="${h - 6}" text-anchor="middle" font-size="10" fill="#64748b">${esc(p.date.slice(5))}</text>
      `).join("")}
    </svg>
  `;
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
          <option value="entreprise">Entreprise (départements &amp; flux)</option>
          <option value="boutique">Boutique (tout-en-un sur 1 dashboard)</option>
        </select>
        <select name="pack">
          <option value="5000">5 000 FCFA / mois</option>
          <option value="15000">15 000 FCFA / mois</option>
          <option value="25000">25 000 FCFA / mois</option>
        </select>
        <input name="patronNom" placeholder="Nom du Patron / Chef" required />
        <input name="email" type="email" placeholder="E-mail initial du Patron" required />
        <input name="password" type="password" minlength="6" placeholder="Mot de passe initial" required />
        <button class="btn btn-primary" type="submit">Créer le compte</button>
      </form>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Comptes clients</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nom</th><th>Type</th><th>Pack</th><th>E-mail</th><th>Statut</th><th>Actions</th></tr></thead>
          <tbody>
            ${list.map((c) => `
              <tr>
                <td><strong>${esc(c.nom)}</strong></td><td>${esc(c.type)}</td><td>${fmtFCFA(c.pack)}</td><td>${esc(c.email || "")}</td>
                <td><span class="badge ${c.statut === "bloque" ? "b-err" : "b-ok"}">${c.statut === "bloque" ? "Bloqué" : "Actif"}</span></td>
                <td>
                  <button class="btn btn-sm btn-warn" data-toggle-org="${c.id}">${c.statut === "bloque" ? "Réactiver" : "Bloquer"}</button>
                  <button class="btn btn-sm btn-err" data-del-org="${c.id}">Supprimer</button>
                </td>
              </tr>
            `).join("")}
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
      const nom = String(f.get("nom")).trim();
      const uid = await createAuthAccount(email, password);

      const orgRef = await addDoc(collection(db, "entreprises"), {
        nom, type, pack: Number(f.get("pack")), email, statut: "actif",
        docStyle: { nom, couleur: "#1d63ed", adresse: "", telephone: "", mentions: "" },
        createdAt: serverTimestamp()
      });

      await setDoc(doc(db, "utilisateurs", uid), {
        nom: String(f.get("patronNom")).trim(), email, role: "patron",
        departement: type === "boutique" ? "Boutique" : "Direction",
        entrepriseId: orgRef.id, actif: true, createdAt: serverTimestamp()
      });

      toast("Compte créé.");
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
      await updateDoc(doc(db, "entreprises", org.id), { statut: org.statut === "bloque" ? "actif" : "bloque" });
      await loadAll();
      renderSuperEntreprises(el);
    };
  });

  el.querySelectorAll("[data-del-org]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Supprimer les données Firestore de ce compte ?")) return;
      const cid = btn.dataset.delOrg;
      for (const u of (state.data.utilisateurs || []).filter((x) => x.entrepriseId === cid)) {
        await deleteDoc(doc(db, "utilisateurs", u.id));
      }
      for (const sub of ["departements", "clients", "produits", "commandes", "factures", "encaissements", "journal", "activites"]) {
        const docs = await loadSub(cid, sub);
        for (const d of docs) await deleteDoc(doc(db, "entreprises", cid, sub, d.id));
      }
      await deleteDoc(doc(db, "entreprises", cid));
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
  el.innerHTML = `<div class="card"><div class="card-title" style="margin-bottom:12px;">Revenus mensuels par pack</div>${byPack.map((b) => `
    <div class="bar-row"><span>${esc(b.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round((b.total / max) * 100)}%"></div></div><strong>${fmtFCFA(b.total)}</strong></div>
  `).join("")}</div>`;
}

// SUPERVISION PATRON
function renderDashboard(el) {
  const { produits = [], factures = [], activites = [], clients = [], departements = [], utilisateurs = [] } = state.data;
  const caTTC = factures.reduce((s, f) => s + Number(f.ttc || 0), 0);
  const creances = factures.reduce((s, f) => s + Number(f.reste || 0), 0);
  const tva = factures.reduce((s, f) => s + Number(f.tva || 0), 0);
  const stockVal = produits.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prix || 0), 0);

  const qClient = String(state.clientFilter || "").trim().toLowerCase();
  const topClients = clients
    .filter((c) => !qClient || String(c.nom || "").toLowerCase().includes(qClient))
    .map((c) => ({ nom: c.nom, total: factures.filter((f) => f.clientId === c.id).reduce((s, f) => s + Number(f.ttc || 0), 0) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);
  const maxC = Math.max(1, ...topClients.map((x) => x.total));

  const acts = activites.filter((a) => state.deptFilter === "all" || a.departement === state.deptFilter);

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><small>Ventes TTC</small><strong>${fmtFCFA(caTTC)}</strong></div>
      <div class="kpi"><small>Créances clients</small><strong>${fmtFCFA(creances)}</strong></div>
      <div class="kpi"><small>Valeur stock</small><strong>${fmtFCFA(stockVal)}</strong></div>
      <div class="kpi"><small>TVA (443)</small><strong>${fmtFCFA(tva)}</strong></div>
    </div>

    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Départements &amp; responsables (${departements.length})</div>
      <div class="table-wrap"><table><thead><tr><th>Département</th><th>Responsable</th><th>E-mail</th><th>Mouvements</th></tr></thead><tbody>
        ${departements.map((d) => {
          const resp = utilisateurs.find((u) => String(u.departement || "").toLowerCase() === String(d.nom || "").toLowerCase());
          const nb = activites.filter((a) => a.departement === d.nom).length;
          return `<tr><td><strong>${esc(d.nom)}</strong></td><td>${esc(resp?.nom || "—")}</td><td>${esc(resp?.email || "—")}</td><td><span class="badge b-info">${nb}</span></td></tr>`;
        }).join("")}
      </tbody></table></div>
    </div>

    <div class="charts-grid">
      <div class="card"><div class="card-title" style="margin-bottom:10px;">Évolution des ventes</div>${buildSalesChart(factures)}</div>
      <div class="card">
        <div class="card-head">
          <div class="card-title">Meilleurs clients</div>
          <input id="filterClient" placeholder="Filtrer client..." value="${esc(state.clientFilter)}" style="max-width:180px;" />
        </div>
        ${topClients.length ? topClients.map((c) => `
          <div class="bar-row"><span>${esc(c.nom)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.total / maxC) * 100)}%"></div></div><strong>${fmtFCFA(c.total)}</strong></div>
        `).join("") : `<p style="color:var(--muted);">Aucun client.</p>`}
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">Mouvements par département</div>
        <select id="deptFilter" style="max-width:210px;">
          <option value="all">Tous les départements</option>
          ${departements.map((d) => `<option value="${esc(d.nom)}" ${state.deptFilter === d.nom ? "selected" : ""}>${esc(d.nom)}</option>`).join("")}
        </select>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Date</th><th>Département</th><th>Mouvement</th><th>Auteur</th></tr></thead><tbody>
        ${acts.slice().reverse().slice(0, 25).map((a) => `<tr><td>${esc(a.date || "")}</td><td><span class="badge b-info">${esc(a.departement || "")}</span></td><td>${esc(a.texte || "")}</td><td>${esc(a.auteur || "")}</td></tr>`).join("")}
      </tbody></table></div>
    </div>
  `;

  el.querySelector("#filterClient")?.addEventListener("input", (e) => { state.clientFilter = e.target.value; renderRoute(); });
  el.querySelector("#deptFilter")?.addEventListener("change", (e) => { state.deptFilter = e.target.value; renderRoute(); });
}

// COMMERCIAL
function renderCommercial(el, embedded = false) {
  const cid = state.company.id;
  const { clients = [], produits = [], commandes = [] } = state.data;
  const q = String(state.searchBon || "").trim().toLowerCase();
  const filtered = commandes.filter((c) => !q || String(c.bonNum || "").toLowerCase().includes(q) || String(c.clientNom || "").toLowerCase().includes(q));

  const html = `
    <div class="two-col">
      <div class="card">
        <div class="card-title" style="margin-bottom:10px;">Nouveau client</div>
        <form id="clientForm" class="grid-form">
          <input name="nom" placeholder="Nom du client" required />
          <input name="telephone" placeholder="Téléphone" />
          <select name="assujettiTVA"><option value="true">TVA 18% : Oui</option><option value="false">TVA 18% : Non</option></select>
          <button class="btn btn-primary" type="submit">Ajouter</button>
        </form>
      </div>
      <div class="card">
        <div class="card-title" style="margin-bottom:10px;">Nouvelle commande → Bon d'enlèvement</div>
        <form id="cmdForm" class="grid-form">
          <select name="clientId" required><option value="">Client...</option>${clients.map((c) => `<option value="${c.id}">${esc(c.nom)}</option>`).join("")}</select>
          <select name="prodId" required><option value="">Produit...</option>${produits.map((p) => `<option value="${p.id}">${esc(p.nom)} (Stock: ${Number(p.qte || 0)})</option>`).join("")}</select>
          <input name="qte" type="number" min="1" value="1" required />
          <button class="btn btn-ok" type="submit">Générer BON</button>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">Bons d'enlèvement</div>
        <input id="searchBonCom" placeholder="Rechercher BON-xxxxxx ou client" value="${esc(state.searchBon)}" style="max-width:250px;" />
      </div>
      <div class="table-wrap"><table><thead><tr><th>Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th>HT</th><th>Statut</th><th>Action</th></tr></thead><tbody>
        ${filtered.map((c) => `
          <tr>
            <td><strong>${esc(c.bonNum)}</strong></td><td>${esc(c.clientNom)}</td><td>${esc(c.prodNom)}</td>
            <td>${Number(c.qte || 0)}</td><td>${fmtFCFA(c.ht)}</td>
            <td><span class="badge ${c.statut === "valide_magasin" ? "b-ok" : "b-warn"}">${esc(c.statut)}</span></td>
            <td><button class="btn btn-sm btn-outline" data-print-bon="${c.id}">Imprimer BON</button></td>
          </tr>
        `).join("")}
      </tbody></table></div>
    </div>
  `;
  if (embedded) el.innerHTML += html; else el.innerHTML = html;

  el.querySelector("#searchBonCom")?.addEventListener("input", (e) => { state.searchBon = e.target.value; renderRoute(); });

  el.querySelector("#clientForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await addDoc(collection(db, "entreprises", cid, "clients"), {
      nom: String(f.get("nom")).trim(), telephone: String(f.get("telephone") || "").trim(), assujettiTVA: f.get("assujettiTVA") === "true"
    });
    await logActivite(cid, "Commercial", `Client ajouté : ${f.get("nom")}`);
    toast("Client enregistré.");
    await loadAll(); renderRoute();
  };

  el.querySelector("#cmdForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const client = clients.find((x) => x.id === f.get("clientId"));
    const prod = produits.find((x) => x.id === f.get("prodId"));
    const qte = Number(f.get("qte") || 0);
    if (!client || !prod || qte <= 0) return;
    if (Number(prod.qte || 0) < qte) return toast(`Stock insuffisant (${prod.qte} disponible).`);
    const bonNum = genCode("BON");
    await addDoc(collection(db, "entreprises", cid, "commandes"), {
      bonNum, date: today(), clientId: client.id, clientNom: client.nom, assujettiTVA: Boolean(client.assujettiTVA),
      prodId: prod.id, prodNom: prod.nom, qte, prix: Number(prod.prix || 0), ht: qte * Number(prod.prix || 0),
      statut: "en_attente_magasin", factureGeneree: false
    });
    await logActivite(cid, "Commercial", `Bon ${bonNum} créé (${qte} ${prod.nom})`);
    toast(`Bon ${bonNum} envoyé au Magasin.`);
    await loadAll(); renderShell(); renderRoute();
  };

  el.querySelectorAll("[data-print-bon]").forEach((btn) => {
    btn.onclick = () => {
      const c = commandes.find((x) => x.id === btn.dataset.printBon);
      if (!c) return;
      const st = state.company?.docStyle || {};
      printDocument(`
        <div class="doc-paper">
          <div class="doc-head">
            <div><h2>${esc(st.nom || state.company.nom)}</h2><p>${esc(st.adresse || "")} • ${esc(st.telephone || "")}</p></div>
            <div><strong>BON D'ENLÈVEMENT</strong><br/>${esc(c.bonNum)}</div>
          </div>
          <div class="doc-meta">
            <div><strong>Client :</strong> ${esc(c.clientNom)}</div>
            <div><strong>Date :</strong> ${esc(c.date)}</div>
            <div><strong>Statut :</strong> ${esc(c.statut)}</div>
          </div>
          <table><thead><tr><th>Article</th><th>Quantité</th><th>Prix unitaire</th><th>Total HT</th></tr></thead>
          <tbody><tr><td>${esc(c.prodNom)}</td><td>${Number(c.qte)}</td><td>${fmtFCFA(c.prix)}</td><td>${fmtFCFA(c.ht)}</td></tr></tbody></table>
          <div class="doc-foot">${esc(st.mentions || "Bon valable pour enlèvement après visa du Magasin.")}</div>
        </div>
      `);
    };
  });
}

// MAGASIN
function renderMagasin(el, embedded = false) {
  const cid = state.company.id;
  const { produits = [], commandes = [] } = state.data;
  const q = String(state.searchBon || "").trim().toLowerCase();
  const pending = commandes.filter((c) => c.statut === "en_attente_magasin" && (!q || String(c.bonNum || "").toLowerCase().includes(q)));
  const w = state.stockWizard;

  const html = `
    <div class="card">
      <div class="card-head">
        <div class="card-title">Bons à valider (sortie de stock unique)</div>
        <input id="searchBonMag" placeholder="Rechercher BON-xxxxxx" value="${esc(state.searchBon)}" style="max-width:220px;" />
      </div>
      <div class="table-wrap"><table><thead><tr><th>Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th>Stock</th><th>Action</th></tr></thead><tbody>
        ${pending.length ? pending.map((c) => {
          const p = produits.find((x) => x.id === c.prodId);
          return `<tr><td><strong>${esc(c.bonNum)}</strong></td><td>${esc(c.clientNom)}</td><td>${esc(c.prodNom)}</td><td>${Number(c.qte)}</td><td>${Number(p?.qte || 0)}</td><td><button class="btn btn-sm btn-ok" data-val-bon="${c.id}">Valider sortie</button></td></tr>`;
        }).join("") : `<tr><td colspan="6" style="color:var(--muted);">Aucun bon en attente.</td></tr>`}
      </tbody></table></div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Entrée stock de départ / Nouvel stock (Étape ${w.step}/3)</div></div>
      <div id="wizBox"></div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">Catalogue &amp; stock</div></div>
      <div class="table-wrap"><table><thead><tr><th>Produit</th><th>Qté</th><th>Prix</th><th>Seuil</th><th>Actions</th></tr></thead><tbody>
        ${produits.map((p) => `
          <tr>
            <td><strong>${esc(p.nom)}</strong></td><td>${Number(p.qte || 0)}</td><td>${fmtFCFA(p.prix)}</td><td>${Number(p.seuil || 5)}</td>
            <td>
              <button class="btn btn-sm btn-outline" data-edit-p="${p.id}">Modifier</button>
              <button class="btn btn-sm btn-err" data-del-p="${p.id}">Supprimer</button>
            </td>
          </tr>
        `).join("")}
      </tbody></table></div>
    </div>
  `;
  if (embedded) el.innerHTML += html; else el.innerHTML = html;

  el.querySelector("#searchBonMag")?.addEventListener("input", (e) => { state.searchBon = e.target.value; renderRoute(); });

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
        toast(`Bon ${cmd.bonNum} transmis à la Comptabilité.`);
        await loadAll(); renderShell(); renderRoute();
      } catch (err) { toast(err?.message || "Erreur."); btn.disabled = false; }
    };
  });

  const wiz = el.querySelector("#wizBox");
  if (w.step === 1) {
    wiz.innerHTML = `<div class="grid-form"><input id="wCount" type="number" min="1" max="30" value="${w.count}" placeholder="Nombre de produits" /><button id="wNext1" class="btn btn-primary">Suivant</button></div>`;
    wiz.querySelector("#wNext1").onclick = () => {
      w.count = Math.max(1, Math.min(30, Number(wiz.querySelector("#wCount").value || 1)));
      w.names = Array.from({ length: w.count }, (_, i) => w.names[i] || "");
      w.step = 2; renderRoute();
    };
  } else if (w.step === 2) {
    wiz.innerHTML = `<div class="grid-form">${w.names.map((n, i) => `<input class="wName" value="${esc(n)}" placeholder="Nom produit ${i + 1}" />`).join("")}</div>
      <div style="margin-top:10px;display:flex;gap:8px;"><button id="wBack2" class="btn btn-outline">Retour</button><button id="wNext2" class="btn btn-primary">Suivant</button></div>`;
    wiz.querySelector("#wBack2").onclick = () => { w.step = 1; renderRoute(); };
    wiz.querySelector("#wNext2").onclick = () => {
      w.names = [...wiz.querySelectorAll(".wName")].map((inp, i) => inp.value.trim() || `Produit ${i + 1}`);
      w.items = w.names.map((nom, i) => ({ nom, qte: w.items[i]?.qte ?? 10, prix: w.items[i]?.prix ?? 1000, seuil: w.items[i]?.seuil ?? 5 }));
      w.step = 3; renderRoute();
    };
  } else {
    wiz.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Produit</th><th>Qté départ</th><th>Prix FCFA</th><th>Seuil</th></tr></thead><tbody>
      ${w.items.map((it) => `<tr><td>${esc(it.nom)}</td><td><input class="wQte" type="number" min="0" value="${it.qte}" /></td><td><input class="wPrix" type="number" min="0" value="${it.prix}" /></td><td><input class="wSeuil" type="number" min="0" value="${it.seuil}" /></td></tr>`).join("")}
    </tbody></table></div>
      <div style="margin-top:10px;display:flex;gap:8px;"><button id="wBack3" class="btn btn-outline">Retour</button><button id="wPreview" class="btn btn-ok">Aperçu &amp; Enregistrer</button></div>`;
    wiz.querySelector("#wBack3").onclick = () => { w.step = 2; renderRoute(); };
    wiz.querySelector("#wPreview").onclick = () => {
      const qtes = [...wiz.querySelectorAll(".wQte")].map((x) => Number(x.value || 0));
      const prixs = [...wiz.querySelectorAll(".wPrix")].map((x) => Number(x.value || 0));
      const seuils = [...wiz.querySelectorAll(".wSeuil")].map((x) => Number(x.value || 5));
      const preview = w.items.map((it, i) => ({ nom: it.nom, qte: qtes[i], prix: prixs[i], seuil: seuils[i] }));
      openModal(`
        <h3>Aperçu du stock de départ</h3>
        <div class="table-wrap" style="margin:12px 0;"><table><thead><tr><th>Produit</th><th>Qté</th><th>Prix</th><th>Seuil</th></tr></thead><tbody>
          ${preview.map((p) => `<tr><td>${esc(p.nom)}</td><td>${p.qte}</td><td>${fmtFCFA(p.prix)}</td><td>${p.seuil}</td></tr>`).join("")}
        </tbody></table></div>
        <div style="display:flex;gap:8px;"><button id="confirmStock" class="btn btn-ok">Enregistrer</button><button id="cancelStock" class="btn btn-outline">Annuler</button></div>
      `);
      document.getElementById("cancelStock").onclick = closeModal;
      document.getElementById("confirmStock").onclick = async () => {
        for (const p of preview) await addDoc(collection(db, "entreprises", cid, "produits"), p);
        await logActivite(cid, "Magasin", `Stock de départ enregistré (${preview.length} produits)`);
        state.stockWizard = { step: 1, count: 3, names: [], items: [] };
        closeModal(); toast("Stock enregistré."); await loadAll(); renderRoute();
      };
    };
  }

  el.querySelectorAll("[data-edit-p]").forEach((btn) => {
    btn.onclick = () => {
      const p = produits.find((x) => x.id === btn.dataset.editP);
      if (!p) return;
      openModal(`
        <h3>Modifier ${esc(p.nom)}</h3>
        <form id="editPForm" class="grid-form" style="margin-top:12px;">
          <input name="nom" value="${esc(p.nom)}" required />
          <input name="qte" type="number" min="0" value="${Number(p.qte || 0)}" required />
          <input name="prix" type="number" min="0" value="${Number(p.prix || 0)}" required />
          <input name="seuil" type="number" min="0" value="${Number(p.seuil || 5)}" required />
          <button class="btn btn-primary" type="submit">Enregistrer</button>
        </form>
      `);
      document.getElementById("editPForm").onsubmit = async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        await updateDoc(doc(db, "entreprises", cid, "produits", p.id), {
          nom: String(f.get("nom")).trim(), qte: Number(f.get("qte") || 0), prix: Number(f.get("prix") || 0), seuil: Number(f.get("seuil") || 5)
        });
        await logActivite(cid, "Magasin", `Produit modifié : ${f.get("nom")}`);
        closeModal(); toast("Produit mis à jour."); await loadAll(); renderRoute();
      };
    };
  });

  el.querySelectorAll("[data-del-p]").forEach((btn) => {
    btn.onclick = async () => {
      await deleteDoc(doc(db, "entreprises", cid, "produits", btn.dataset.delP));
      toast("Produit supprimé."); await loadAll(); renderRoute();
    };
  });
}

// COMPTABILITÉ + GRAND LIVRE
function renderComptabilite(el, embedded = false) {
  const cid = state.company.id;
  const { commandes = [], factures = [], journal = [] } = state.data;
  const qBon = String(state.searchBon || "").trim().toLowerCase();
  const qFac = String(state.searchFac || "").trim().toLowerCase();

  const validBons = commandes.filter((c) => c.statut === "valide_magasin" && (!qBon || String(c.bonNum || "").toLowerCase().includes(qBon)));
  const filteredFacs = factures.filter((f) => !qFac || String(f.facNum || "").toLowerCase().includes(qFac) || String(f.clientNom || "").toLowerCase().includes(qFac));
  const grandLivre = buildGrandLivre(journal);

  const html = `
    <div class="card">
      <div class="card-head">
        <div class="card-title">Bons validés par le Magasin (générer / refaire facture)</div>
        <input id="searchBonCompta" placeholder="Rechercher BON-xxxxxx" value="${esc(state.searchBon)}" style="max-width:220px;" />
      </div>
      <div class="table-wrap"><table><thead><tr><th>Bon</th><th>Client</th><th>HT</th><th>État</th><th>Actions</th></tr></thead><tbody>
        ${validBons.length ? validBons.map((b) => `
          <tr>
            <td><strong>${esc(b.bonNum)}</strong></td><td>${esc(b.clientNom)}</td><td>${fmtFCFA(b.ht)}</td>
            <td>${b.factureGeneree ? `<span class="badge b-ok">Facturé</span>` : `<span class="badge b-warn">À facturer</span>`}</td>
            <td>
              ${!b.factureGeneree ? `<button class="btn btn-sm btn-primary" data-gen-fac="${b.id}">Générer facture</button>` : `<button class="btn btn-sm btn-outline" data-regen-fac="${b.id}">Refaire facture</button>`}
            </td>
          </tr>
        `).join("") : `<tr><td colspan="5" style="color:var(--muted);">Aucun bon validé.</td></tr>`}
      </tbody></table></div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">Factures &amp; règlements</div>
        <input id="searchFacCompta" placeholder="Rechercher FAC-xxxxxx ou client" value="${esc(state.searchFac)}" style="max-width:240px;" />
      </div>
      <div class="table-wrap"><table><thead><tr><th>Facture</th><th>Client</th><th>TTC</th><th>Reste</th><th>Actions</th></tr></thead><tbody>
        ${filteredFacs.map((f) => `
          <tr>
            <td><strong>${esc(f.facNum)}</strong></td><td>${esc(f.clientNom)}</td><td><strong>${fmtFCFA(f.ttc)}</strong></td><td>${fmtFCFA(f.reste)}</td>
            <td>
              <button class="btn btn-sm btn-outline" data-print-fac="${f.id}">Imprimer</button>
              ${Number(f.reste || 0) > 0 ? `<button class="btn btn-sm btn-ok" data-pay-fac="${f.id}">Régler</button>` : `<span class="badge b-ok">Soldée</span>`}
            </td>
          </tr>
        `).join("")}
      </tbody></table></div>
    </div>

    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Journal SYSCOHADA</div>
      <div class="table-wrap"><table><thead><tr><th>Date</th><th>Pièce</th><th>Libellé</th><th>Montant</th></tr></thead><tbody>
        ${journal.slice().reverse().map((r) => `<tr><td>${esc(r.date)}</td><td><strong>${esc(r.piece)}</strong></td><td>${esc(r.libelle)}</td><td>${fmtFCFA(r.totalDebit)}</td></tr>`).join("")}
      </tbody></table></div>
    </div>

    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Grand Livre SYSCOHADA</div>
      <div class="table-wrap"><table><thead><tr><th>Compte</th><th>Total Débit</th><th>Total Crédit</th><th>Solde</th></tr></thead><tbody>
        ${grandLivre.length ? grandLivre.map((g) => {
          const solde = g.debit - g.credit;
          const labelSolde = solde >= 0 ? `Débiteur ${fmtFCFA(solde)}` : `Créditeur ${fmtFCFA(Math.abs(solde))}`;
          return `<tr><td><strong>${esc(g.compte)}</strong></td><td>${fmtFCFA(g.debit)}</td><td>${fmtFCFA(g.credit)}</td><td>${labelSolde}</td></tr>`;
        }).join("") : `<tr><td colspan="4" style="color:var(--muted);">Aucune écriture comptable.</td></tr>`}
      </tbody></table></div>
    </div>
  `;
  if (embedded) el.innerHTML += html; else el.innerHTML = html;

  el.querySelector("#searchBonCompta")?.addEventListener("input", (e) => { state.searchBon = e.target.value; renderRoute(); });
  el.querySelector("#searchFacCompta")?.addEventListener("input", (e) => { state.searchFac = e.target.value; renderRoute(); });

  async function createInvoiceFromBon(bon, isRedo = false) {
    const ht = Number(bon.ht || 0);
    const tva = bon.assujettiTVA ? Math.round(ht * TVA_RATE) : 0;
    const ttc = ht + tva;
    const facNum = genCode("FAC");
    await addDoc(collection(db, "entreprises", cid, "factures"), {
      facNum, bonNum: bon.bonNum, date: today(), clientId: bon.clientId, clientNom: bon.clientNom,
      ht, tva, ttc, paye: 0, reste: ttc, redo: isRedo
    });
    const lignes = bon.assujettiTVA
      ? [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }, { compte: "443", debit: 0, credit: tva }]
      : [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }];
    await addJournal(cid, facNum, `${isRedo ? "Refacturation" : "Facture"} ${facNum} — ${bon.clientNom}`, lignes);
    await updateDoc(doc(db, "entreprises", cid, "commandes", bon.id), { factureGeneree: true, derniereFacture: facNum });
    await logActivite(cid, "Comptabilité", `${isRedo ? "Facture refaite" : "Facture générée"} : ${facNum}`);
    toast(`Facture ${facNum} prête.`);
    await loadAll(); renderShell(); renderRoute();
  }

  el.querySelectorAll("[data-gen-fac]").forEach((btn) => {
    btn.onclick = async () => {
      const bon = commandes.find((x) => x.id === btn.dataset.genFac);
      if (!bon || bon.factureGeneree) return;
      btn.disabled = true;
      await createInvoiceFromBon(bon, false);
    };
  });

  el.querySelectorAll("[data-regen-fac]").forEach((btn) => {
    btn.onclick = async () => {
      const bon = commandes.find((x) => x.id === btn.dataset.regenFac);
      if (!bon || !confirm(`Refaire une facture pour le bon ${bon.bonNum} ?`)) return;
      btn.disabled = true;
      await createInvoiceFromBon(bon, true);
    };
  });

  el.querySelectorAll("[data-print-fac]").forEach((btn) => {
    btn.onclick = () => {
      const f = factures.find((x) => x.id === btn.dataset.printFac);
      if (!f) return;
      const st = state.company?.docStyle || {};
      printDocument(`
        <div class="doc-paper">
          <div class="doc-head">
            <div><h2>${esc(st.nom || state.company.nom)}</h2><p>${esc(st.adresse || "")} • ${esc(st.telephone || "")}</p></div>
            <div><strong>FACTURE</strong><br/>${esc(f.facNum)}</div>
          </div>
          <div class="doc-meta">
            <div><strong>Client :</strong> ${esc(f.clientNom)}</div>
            <div><strong>Bon réf. :</strong> ${esc(f.bonNum)}</div>
            <div><strong>Date :</strong> ${esc(f.date)}</div>
          </div>
          <table><thead><tr><th>Désignation</th><th>HT</th><th>TVA</th><th>TTC</th><th>Reste à payer</th></tr></thead>
          <tbody><tr><td>Livraison ${esc(f.bonNum)}</td><td>${fmtFCFA(f.ht)}</td><td>${fmtFCFA(f.tva)}</td><td><strong>${fmtFCFA(f.ttc)}</strong></td><td>${fmtFCFA(f.reste)}</td></tr></tbody></table>
          <div class="doc-foot">${esc(st.mentions || "Merci pour votre confiance.")}</div>
        </div>
      `);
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
        await addDoc(collection(db, "entreprises", cid, "encaissements"), { facNum: f.facNum, clientNom: f.clientNom, mode, montant, date: today() });
        await updateDoc(doc(db, "entreprises", cid, "factures", f.id), { paye: Number(f.paye || 0) + montant, reste: Math.max(0, max - montant) });
        await addJournal(cid, `REG-${f.facNum}`, `Règlement ${mode} — ${f.facNum}`, [{ compte, debit: montant, credit: 0 }, { compte: "411", debit: 0, credit: montant }]);
        await logActivite(cid, "Comptabilité", `Règlement ${fmtFCFA(montant)} (${mode}) sur ${f.facNum}`);
        closeModal(); toast("Règlement enregistré."); await loadAll(); renderRoute();
      };
    };
  });
}

function renderBoutiqueDashboard(el) {
  const { factures = [], produits = [] } = state.data;
  const caTTC = factures.reduce((s, f) => s + Number(f.ttc || 0), 0);
  const creances = factures.reduce((s, f) => s + Number(f.reste || 0), 0);
  const stockVal = produits.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prix || 0), 0);
  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><small>Ventes TTC</small><strong>${fmtFCFA(caTTC)}</strong></div>
      <div class="kpi"><small>Créances</small><strong>${fmtFCFA(creances)}</strong></div>
      <div class="kpi"><small>Valeur stock</small><strong>${fmtFCFA(stockVal)}</strong></div>
    </div>
    <div class="card"><div class="card-title" style="margin-bottom:10px;">Évolution des ventes</div>${buildSalesChart(factures)}</div>
  `;
  renderCommercial(el, true);
  renderMagasin(el, true);
  renderComptabilite(el, true);
}

function renderJournal(el) { renderComptabilite(el, false); }

// DÉPARTEMENTS & RESPONSABLES (création groupée)
function renderEquipe(el) {
  const cid = state.company.id;
  const { departements = [], utilisateurs = [] } = state.data;
  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Créer un département et son responsable</div>
      <form id="addDeptForm" class="grid-form">
        <input name="nom" placeholder="Nom du département (ex: Commercial)" required />
        <select name="role" required>
          <option value="commercial">Dashboard Commercial</option>
          <option value="magasinier">Dashboard Magasin</option>
          <option value="comptable">Dashboard Comptabilité</option>
        </select>
        <input name="respNom" placeholder="Nom du responsable" required />
        <input name="email" type="email" placeholder="E-mail initial (modifiable)" required />
        <input name="password" type="password" minlength="6" placeholder="Mot de passe initial" required />
        <button class="btn btn-primary" type="submit">Créer département &amp; compte</button>
      </form>
    </div>

    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Départements (${departements.length}) &amp; Responsables (${utilisateurs.length})</div>
      <div class="table-wrap"><table><thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Département</th></tr></thead><tbody>
        ${utilisateurs.map((u) => `<tr><td>${esc(u.nom)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${esc(u.departement || "")}</td></tr>`).join("")}
      </tbody></table></div>
    </div>
  `;

  document.getElementById("addDeptForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    try {
      const deptNom = String(f.get("nom")).trim();
      const respNom = String(f.get("respNom")).trim();
      const email = normEmail(f.get("email"));
      const password = String(f.get("password"));
      const role = String(f.get("role"));
      const uid = await createAuthAccount(email, password);

      await addDoc(collection(db, "entreprises", cid, "departements"), { nom: deptNom, responsableEmail: email });
      await setDoc(doc(db, "utilisateurs", uid), {
        nom: respNom, email, role, departement: deptNom, entrepriseId: cid, actif: true
      });
      await logActivite(cid, "Direction", `Département "${deptNom}" créé (${respNom})`);
      toast("Département et responsable créés.");
      await loadAll();
      renderEquipe(el);
    } catch (err) {
      toast(err?.message || "Erreur création.");
    } finally {
      btn.disabled = false;
    }
  };
}

function renderStyleDoc(el) {
  const cid = state.company.id;
  const st = state.company.docStyle || {};
  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:12px;">Personnalisation des factures et bons</div>
      <form id="styleForm" class="grid-form">
        <input name="nom" value="${esc(st.nom || state.company.nom)}" placeholder="Nom commercial" />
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
      nom: String(f.get("nom")).trim(), telephone: String(f.get("telephone")).trim(),
      adresse: String(f.get("adresse")).trim(), couleur: String(f.get("couleur") || "#1d63ed"),
      mentions: String(f.get("mentions")).trim()
    };
    await updateDoc(doc(db, "entreprises", cid), { docStyle });
    state.company.docStyle = docStyle;
    applyThemeColor(state.profile?.themeColor || docStyle.couleur);
    toast("Modèle enregistré.");
  };
}

function renderParametres(el) {
  const p = state.profile || {};
  el.innerHTML = `
    <div class="two-col">
      <div class="card">
        <div class="card-title" style="margin-bottom:12px;">Interface &amp; profil</div>
        <form id="profForm" class="grid-form">
          <input name="nom" value="${esc(p.nom || "")}" placeholder="Nom complet" required />
          <input name="photo" value="${esc(p.photo || "")}" placeholder="URL photo (optionnel)" />
          <input name="themeColor" type="color" value="${esc(p.themeColor || "#1d63ed")}" />
          <button class="btn btn-primary" type="submit">Enregistrer l'interface</button>
        </form>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:12px;">Paramètres de connexion (modifiables)</div>
        <form id="authForm" class="grid-form">
          <input name="currentPwd" type="password" placeholder="Mot de passe actuel" required />
          <input name="newEmail" type="email" value="${esc(state.user?.email || "")}" placeholder="Nouvel e-mail" required />
          <input name="newPwd" type="password" minlength="6" placeholder="Nouveau mot de passe (optionnel)" />
          <button class="btn btn-ok" type="submit">Mettre à jour la connexion</button>
        </form>
      </div>
    </div>
  `;

  document.getElementById("profForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const nom = String(f.get("nom")).trim();
    const photo = String(f.get("photo") || "").trim();
    const themeColor = String(f.get("themeColor") || "#1d63ed");
    await updateDoc(doc(db, "utilisateurs", state.user.uid), { nom, photo, themeColor });
    state.profile = { ...state.profile, nom, photo, themeColor };
    applyThemeColor(themeColor);
    renderShell();
    toast("Interface mise à jour.");
  };

  document.getElementById("authForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const currentPwd = String(f.get("currentPwd"));
    const newEmail = normEmail(f.get("newEmail"));
    const newPwd = String(f.get("newPwd") || "");
    try {
      const cred = EmailAuthProvider.credential(state.user.email, currentPwd);
      await reauthenticateWithCredential(state.user, cred);
      if (newEmail && newEmail !== normEmail(state.user.email)) {
        await updateEmail(state.user, newEmail);
        await updateDoc(doc(db, "utilisateurs", state.user.uid), { email: newEmail });
      }
      if (newPwd.length >= 6) await updatePassword(state.user, newPwd);
      toast("Paramètres de connexion mis à jour.");
      e.target.reset();
    } catch (err) {
      toast(err?.message || "Vérifiez votre mot de passe actuel.");
    }
  };
}
