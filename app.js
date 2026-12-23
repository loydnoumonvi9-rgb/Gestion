import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  createUserWithEmailAndPassword, updateEmail, updatePassword,
  EmailAuthProvider, reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  query, where, serverTimestamp, runTransaction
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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const state = {
  user: null,
  profile: null,
  company: null,
  route: "dashboard",
  deferredPrompt: null,
  period: "mois",
  cache: {
    entreprises: [],
    departements: [],
    membres: [],
    clients: [],
    stock: [],
    commandes: [],
    bons: [],
    factures: [],
    encaissements: [],
    journal: []
  }
};

const fmtFCFA = (n) => `${Number(n || 0).toLocaleString("fr-FR")} FCFA`;
const toast = (msg) => {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3500);
};

// Modale
const modalBackdrop = document.getElementById("modalBackdrop");
const modalBox = document.getElementById("modalBox");
function openModal(html) {
  modalBox.innerHTML = html;
  modalBackdrop.classList.remove("hidden");
}
function closeModal() {
  modalBackdrop.classList.add("hidden");
  modalBox.innerHTML = "";
}
modalBackdrop.addEventListener("click", (e) => { if (e.target === modalBackdrop) closeModal(); });

// PWA Install
const INSTALL_KEY = "gestion_installed_v4";
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  window.navigator.standalone === true ||
  localStorage.getItem(INSTALL_KEY) === "1";

function refreshInstallUI() {
  const hide = isStandalone() || !state.deferredPrompt;
  ["installBtnLogin", "installBtnTop"].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.classList.toggle("hidden", hide);
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  if (isStandalone()) return;
  state.deferredPrompt = e;
  refreshInstallUI();
});
window.addEventListener("appinstalled", () => {
  localStorage.setItem(INSTALL_KEY, "1");
  state.deferredPrompt = null;
  refreshInstallUI();
  toast("Application installée.");
});
async function handleInstall() {
  if (!state.deferredPrompt) return;
  state.deferredPrompt.prompt();
  const choice = await state.deferredPrompt.userChoice;
  if (choice.outcome === "accepted") localStorage.setItem(INSTALL_KEY, "1");
  state.deferredPrompt = null;
  refreshInstallUI();
}
document.getElementById("installBtnLogin").addEventListener("click", handleInstall);
document.getElementById("installBtnTop").addEventListener("click", handleInstall);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

// Login & Identifiants
function showLoginError(msg) {
  const el = document.getElementById("loginError");
  el.textContent = msg;
  el.classList.remove("hidden");
}
function clearLoginError() {
  const el = document.getElementById("loginError");
  el.textContent = "";
  el.classList.add("hidden");
}

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearLoginError();
  const btn = document.getElementById("loginSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Connexion...";
  try {
    await signInWithEmailAndPassword(auth, document.getElementById("loginEmail").value.trim(), document.getElementById("loginPassword").value);
  } catch (err) {
    showLoginError(err.code || "Identifiants invalides.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Se connecter";
  }
});
document.getElementById("logoutBtn").addEventListener("click", () => signOut(auth));
document.getElementById("burgerBtn").addEventListener("click", () => document.getElementById("sidebar").classList.toggle("open"));

// Bouton Modifier mes identifiants
document.getElementById("credsBtn").addEventListener("click", () => {
  openModal(`
    <div class="card-title">Modifier mes identifiants <button type="button" class="btn btn-sm btn-outline" id="closeCreds">Fermer</button></div>
    <form id="credsForm">
      <div class="field"><label>Mot de passe actuel (obligatoire)</label><input name="currentPass" type="password" required /></div>
      <div class="field"><label>Nouvel e-mail (optionnel)</label><input name="newEmail" type="email" value="${state.user.email || ""}" /></div>
      <div class="field"><label>Nouveau mot de passe (optionnel, 6+ car.)</label><input name="newPass" type="password" minlength="6" /></div>
      <button class="btn btn-primary" type="submit">Mettre à jour</button>
    </form>
  `);
  document.getElementById("closeCreds").onclick = closeModal;
  document.getElementById("credsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const currentPass = f.get("currentPass");
    const newEmail = f.get("newEmail").trim();
    const newPass = f.get("newPass");
    try {
      const cred = EmailAuthProvider.credential(state.user.email, currentPass);
      await reauthenticateWithCredential(state.user, cred);
      if (newEmail && newEmail !== state.user.email) {
        await updateEmail(state.user, newEmail);
        await updateDoc(doc(db, "utilisateurs", state.user.uid), { email: newEmail });
      }
      if (newPass) await updatePassword(state.user, newPass);
      toast("Identifiants mis à jour.");
      closeModal();
    } catch (err) {
      toast(err.code || "Échec : vérifiez votre mot de passe actuel.");
    }
  });
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    state.user = null; state.profile = null; state.company = null;
    document.getElementById("appShell").classList.add("hidden");
    document.getElementById("loginView").classList.remove("hidden");
    refreshInstallUI();
    return;
  }
  try {
    state.user = user;
    const profSnap = await getDoc(doc(db, "utilisateurs", user.uid));
    if (!profSnap.exists()) { showLoginError("Profil introuvable dans Firestore."); await signOut(auth); return; }
    state.profile = { id: profSnap.id, ...profSnap.data() };
    const isSuper = user.uid === SUPER_ADMIN_UID || state.profile.role === "super_admin";

    if (!isSuper) {
      if (!state.profile.actif) { showLoginError("Compte désactivé."); await signOut(auth); return; }
      const compSnap = await getDoc(doc(db, "entreprises", state.profile.entrepriseId));
      if (!compSnap.exists() || compSnap.data().statut !== "actif") {
        showLoginError("Entreprise bloquée ou supprimée."); await signOut(auth); return;
      }
      state.company = { id: compSnap.id, ...compSnap.data() };
    } else {
      state.profile.role = "super_admin";
      state.company = null;
    }

    clearLoginError();
    document.getElementById("loginView").classList.add("hidden");
    document.getElementById("appShell").classList.remove("hidden");
    refreshInstallUI();

    const r = state.profile.role;
    if (r === "super_admin") state.route = "super_admin";
    else if (r === "commercial") state.route = "commandes";
    else if (r === "magasinier") state.route = "bons";
    else if (r === "comptable") state.route = "journal";
    else state.route = "dashboard";

    renderShellMeta();
    await loadData();
    renderRoute();
  } catch (err) {
    showLoginError(`Erreur : ${err.code || err.message || "accès refusé"}`);
    await signOut(auth);
  }
});

function renderShellMeta() {
  const r = state.profile.role;
  document.getElementById("userInfoName").textContent = state.profile.nom || state.profile.email;
  document.getElementById("userInfoRole").textContent = r;
  document.getElementById("companyBadge").textContent = r === "super_admin" ? "Super Admin" : state.company.nom;
  document.getElementById("topbarCompany").textContent = r === "super_admin" ? "FCFA" : (state.company.tvaActive ? "FCFA • TVA 18%" : "FCFA");

  const menus = {
    super_admin: [["super_admin", "Entreprises"]],
    patron: [
      ["dashboard", "Dashboard Patron"],
      ["departements", "Départements & Équipe"],
      ["commandes", "Commandes (Commercial)"],
      ["bons", "Bons & Stock (Magasin)"],
      ["factures", "Factures"],
      ["encaissements", "Encaissements"],
      ["journal", "Journal SYSCOHADA"],
      ["clients", "Comptes clients"],
      ["rapports", "Rapports & Balance"],
      ["modele_doc", "Modèle Factures / BL"],
      ["parametres", "Paramètres"]
    ],
    commercial: [["commandes", "Commandes"], ["clients", "Clients"], ["stock", "Consultation stock"]],
    magasinier: [["bons", "Commandes & BL"], ["stock", "Stock"]],
    comptable: [["journal", "Journal SYSCOHADA"], ["factures", "Factures"], ["encaissements", "Encaissements"], ["clients", "Comptes clients"], ["rapports", "Balance & Rapports"]]
  };

  const nav = document.getElementById("navList");
  nav.innerHTML = "";
  (menus[r] || menus.patron).forEach(([key, label]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `nav-btn ${state.route === key ? "active" : ""}`;
    btn.textContent = label;
    btn.onclick = () => {
      state.route = key;
      document.getElementById("sidebar").classList.remove("open");
      renderShellMeta();
      renderRoute();
    };
    nav.appendChild(btn);
  });
}

async function loadData() {
  if (state.profile.role === "super_admin") {
    const snap = await getDocs(collection(db, "entreprises"));
    state.cache.entreprises = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return;
  }
  const cid = state.company.id;
  const sub = async (name) => {
    try {
      const snap = await getDocs(collection(db, "entreprises", cid, name));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      return [];
    }
  };
  const [departements, clients, stock, commandes, bons, factures, encaissements, journal] = await Promise.all([
    sub("departements"), sub("clients"), sub("stock"), sub("commandes"),
    sub("bons_enlevement"), sub("factures"), sub("encaissements"), sub("journal")
  ]);
  let membres = [];
  try {
    const usersSnap = await getDocs(query(collection(db, "utilisateurs"), where("entrepriseId", "==", cid)));
    membres = usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    membres = [];
  }
  state.cache = { ...state.cache, departements, membres, clients, stock, commandes, bons, factures, encaissements, journal };
}

async function addJournalEntry(cid, ref, libelle, lignes) {
  const d = lignes.reduce((s, l) => s + Number(l.debit || 0), 0);
  const c = lignes.reduce((s, l) => s + Number(l.credit || 0), 0);
  if (Math.round(d) !== Math.round(c)) throw new Error("Écriture déséquilibrée.");
  await addDoc(collection(db, "entreprises", cid, "journal"), {
    date: new Date().toISOString().slice(0, 10), piece: ref, libelle, lignes, totalDebit: d, totalCredit: c, createdAt: serverTimestamp()
  });
}

function renderRoute() {
  const el = document.getElementById("content");
  const routes = {
    super_admin: renderSuperAdmin,
    dashboard: renderDashboard,
    departements: renderDepartements,
    commandes: renderCommandes,
    bons: renderBonsMagasin,
    stock: renderStock,
    factures: renderFactures,
    encaissements: renderEncaissements,
    journal: renderJournal,
    clients: renderClients,
    rapports: renderRapports,
    modele_doc: renderModeleDoc,
    parametres: renderParametres
  };
  (routes[state.route] || renderDashboard)(el);
}

// SUPER ADMIN
function renderSuperAdmin(el) {
  const list = state.cache.entreprises;
  el.innerHTML = `
    <div class="card"><div class="card-title">Créer une entreprise cliente</div>
      <form id="createCompForm" class="form-grid">
        <input name="nom" placeholder="Nom entreprise / boutique" required />
        <input name="telephone" placeholder="Téléphone" required />
        <select name="pack">
          <option value="5000">5 000 FCFA / mois</option>
          <option value="15000">15 000 FCFA / mois</option>
          <option value="25000">25 000 FCFA / mois</option>
        </select>
        <input name="patronNom" placeholder="Nom du Patron" required />
        <input name="patronEmail" type="email" placeholder="Email Patron" required />
        <input name="patronPass" type="password" minlength="6" placeholder="Mot de passe Patron" required />
        <button class="btn btn-primary" type="submit">Créer</button>
      </form>
    </div>
    <div class="card"><div class="card-title">Entreprises (${list.length})</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Entreprise</th><th>Pack</th><th>Statut</th><th>Actions</th></tr></thead>
        <tbody>${list.map((e) => `
          <tr>
            <td><strong>${e.nom}</strong></td>
            <td>${fmtFCFA(e.pack)}</td>
            <td><span class="badge ${e.statut === "actif" ? "badge-ok" : "badge-err"}">${e.statut}</span></td>
            <td>
              <button class="btn btn-sm btn-outline" onclick="window.__toggleComp('${e.id}','${e.statut}')">${e.statut === "actif" ? "Bloquer" : "Réactiver"}</button>
              <button class="btn btn-sm btn-danger" onclick="window.__deleteComp('${e.id}')">Supprimer</button>
            </td>
          </tr>
        `).join("")}</tbody>
      </table></div>
    </div>
  `;
  document.getElementById("createCompForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.textContent = "Création...";
    try {
      const f = new FormData(e.target);
      const email = f.get("patronEmail").trim().toLowerCase();
      const existing = await getDocs(query(collection(db, "entreprises"), where("patronEmail", "==", email)));
      if (!existing.empty) {
        toast("Une entreprise existe déjà avec cet email Patron.");
        return;
      }
      const compRef = await addDoc(collection(db, "entreprises"), {
        nom: f.get("nom").trim(), telephone: f.get("telephone").trim(),
        patronEmail: email, pack: Number(f.get("pack")), statut: "actif", tvaActive: true,
        invoiceTemplate: { couleur: "#1d63ed", nif: "", adresse: "", pied: "Merci pour votre confiance." },
        createdAt: serverTimestamp()
      });
      const sec = initializeApp(firebaseConfig, "sa-" + Date.now());
      const secAuth = getAuth(sec);
      const cred = await createUserWithEmailAndPassword(secAuth, email, f.get("patronPass"));
      await setDoc(doc(db, "utilisateurs", cred.user.uid), {
        nom: f.get("patronNom").trim(), email,
        role: "patron", entrepriseId: compRef.id, actif: true
      });
      await signOut(secAuth);
      e.target.reset();
      toast("Entreprise créée.");
      await loadData();
      renderSuperAdmin(el);
    } catch (err) {
      toast(err.code || err.message || "Erreur de création.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Créer";
    }
  });
}
window.__toggleComp = async (id, statut) => {
  await updateDoc(doc(db, "entreprises", id), { statut: statut === "actif" ? "bloque" : "actif" });
  toast("Statut mis à jour."); await loadData(); renderSuperAdmin(document.getElementById("content"));
};
window.__deleteComp = async (id) => {
  if (!confirm("Supprimer définitivement cette entreprise ?")) return;
  await deleteDoc(doc(db, "entreprises", id));
  toast("Entreprise supprimée."); await loadData(); renderSuperAdmin(document.getElementById("content"));
};

// DASHBOARD PATRON
function renderDashboard(el) {
  const now = new Date();
  const filterByPeriod = (item) => {
    const d = item.date ? new Date(item.date) : now;
    if (state.period === "jour") return d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
    if (state.period === "mois") return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    return d.getFullYear() === now.getFullYear();
  };
  const facts = state.cache.factures.filter(filterByPeriod);
  const ca = facts.reduce((s, f) => s + Number(f.totalTTC || 0), 0);
  const enc = state.cache.encaissements.reduce((s, p) => s + Number(p.montant || 0), 0);
  const stockVal = state.cache.stock.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prixAchat || 0), 0);
  const enAttenteMag = state.cache.commandes.filter((c) => c.statut === "en_attente_magasin").length;

  el.innerHTML = `
    <div class="card-title">
      <div>
        <button class="btn btn-sm ${state.period === "jour" ? "btn-primary" : "btn-outline"}" onclick="window.__setPeriod('jour')">Journalier</button>
        <button class="btn btn-sm ${state.period === "mois" ? "btn-primary" : "btn-outline"}" onclick="window.__setPeriod('mois')">Mensuel</button>
        <button class="btn btn-sm ${state.period === "annee" ? "btn-primary" : "btn-outline"}" onclick="window.__setPeriod('annee')">Annuel</button>
      </div>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Ventes TTC</div><div class="kpi-value">${fmtFCFA(ca)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Encaissements</div><div class="kpi-value">${fmtFCFA(enc)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Valeur Stock</div><div class="kpi-value">${fmtFCFA(stockVal)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Commandes Magasin</div><div class="kpi-value">${enAttenteMag}</div></div>
    </div>
  `;
}
window.__setPeriod = (p) => { state.period = p; renderDashboard(document.getElementById("content")); };

// DÉPARTEMENTS & ÉQUIPE
function renderDepartements(el) {
  el.innerHTML = `
    <div class="card"><div class="card-title">Créer un département</div>
      <form id="deptForm" class="form-grid">
        <input name="nom" placeholder="Ex: Comptabilité, Commercial, Magasin" required />
        <button class="btn btn-primary" type="submit">Ajouter département</button>
      </form>
      <div style="margin-top:12px;">${state.cache.departements.map((d) => `<span class="badge badge-info" style="margin-right:6px;">${d.nom}</span>`).join("")}</div>
    </div>
    <div class="card"><div class="card-title">Créer un compte collaborateur</div>
      <form id="membreForm" class="form-grid">
        <input name="nom" placeholder="Nom complet" required />
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" minlength="6" placeholder="Mot de passe" required />
        <select name="role">
          <option value="commercial">Commercial</option>
          <option value="magasinier">Magasinier</option>
          <option value="comptable">Comptable</option>
        </select>
        <button class="btn btn-primary" type="submit">Créer compte</button>
      </form>
    </div>
  `;
  document.getElementById("deptForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await addDoc(collection(db, "entreprises", state.company.id, "departements"), { nom: f.get("nom").trim() });
    toast("Département ajouté."); await loadData(); renderDepartements(el);
  });
  document.getElementById("membreForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const sec = initializeApp(firebaseConfig, "m-" + Date.now());
    const secAuth = getAuth(sec);
    const cred = await createUserWithEmailAndPassword(secAuth, f.get("email").trim(), f.get("password"));
    await setDoc(doc(db, "utilisateurs", cred.user.uid), {
      nom: f.get("nom").trim(), email: f.get("email").trim(),
      role: f.get("role"), entrepriseId: state.company.id, actif: true
    });
    await signOut(secAuth);
    e.target.reset();
    toast("Collaborateur créé.");
  });
}

// COMMERCIAL
function renderCommandes(el) {
  const { clients, stock, commandes } = state.cache;
  el.innerHTML = `
    <div class="card"><div class="card-title">Nouvelle commande client</div>
      <form id="cmdForm" class="form-grid">
        <select name="clientId" required><option value="">Client...</option>${clients.map((c) => `<option value="${c.id}">${c.nom}</option>`).join("")}</select>
        <select name="articleId" required><option value="">Article...</option>${stock.map((p) => `<option value="${p.id}">${p.nom} (${fmtFCFA(p.prixVente)})</option>`).join("")}</select>
        <input name="qte" type="number" min="1" value="1" required />
        <button class="btn btn-primary" type="submit">Valider commande</button>
      </form>
    </div>
    <div class="card"><div class="card-title">Commandes transmises aux départements</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Réf</th><th>Client</th><th>Article</th><th>Qté</th><th>HT</th><th>Statut</th></tr></thead>
        <tbody>${commandes.map((c) => `
          <tr>
            <td>${c.ref}</td><td>${c.clientNom}</td><td>${c.articleNom}</td><td>${c.qte}</td><td>${fmtFCFA(c.montantHT)}</td>
            <td><span class="badge ${c.statut === "livre_en_attente_compta" ? "badge-ok" : "badge-warn"}">${c.statut}</span></td>
          </tr>
        `).join("")}</tbody>
      </table></div>
    </div>
  `;
  document.getElementById("cmdForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const client = clients.find((c) => c.id === f.get("clientId"));
    const art = stock.find((p) => p.id === f.get("articleId"));
    const qte = Number(f.get("qte"));
    const ref = "CMD-" + Date.now().toString().slice(-6);
    await addDoc(collection(db, "entreprises", state.company.id, "commandes"), {
      ref, date: new Date().toISOString().slice(0, 10),
      clientId: client.id, clientNom: client.nom, clientTva: client.tvaApplicable !== false,
      articleId: art.id, articleNom: art.nom, qte,
      prixUnitaireHT: Number(art.prixVente || 0),
      montantHT: qte * Number(art.prixVente || 0),
      statut: "en_attente_magasin"
    });
    toast("Commande transmise au Magasin et à la Comptabilité.");
    await loadData(); renderCommandes(el);
  });
}

// MAGASIN
function renderBonsMagasin(el) {
  const enAttente = state.cache.commandes.filter((c) => c.statut === "en_attente_magasin");
  const bons = state.cache.bons;
  el.innerHTML = `
    <div class="card"><div class="card-title">Commandes à préparer (sortie stock à la validation)</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Réf</th><th>Client</th><th>Article</th><th>Qté</th><th>Action</th></tr></thead>
        <tbody>${enAttente.map((c) => `
          <tr>
            <td>${c.ref}</td><td>${c.clientNom}</td><td>${c.articleNom}</td><td>${c.qte}</td>
            <td><button class="btn btn-sm btn-success" onclick="window.__validerBL('${c.id}')">Valider &amp; Établir BL</button></td>
          </tr>
        `).join("")}</tbody>
      </table></div>
    </div>
    <div class="card"><div class="card-title">Bons de livraison établis</div>
      <div class="table-wrap"><table>
        <thead><tr><th>BL</th><th>Client</th><th>Article</th><th>Qté</th><th>Action</th></tr></thead>
        <tbody>${bons.map((b) => `
          <tr>
            <td>${b.ref}</td><td>${b.clientNom}</td><td>${b.articleNom}</td><td>${b.qte}</td>
            <td><button class="btn btn-sm btn-primary" onclick="window.__facturerBL('${b.id}')">Facturer (Compta)</button></td>
          </tr>
        `).join("")}</tbody>
      </table></div>
    </div>
  `;
}

window.__validerBL = async (cmdId) => {
  const cmd = state.cache.commandes.find((c) => c.id === cmdId);
  if (!cmd) return;
  const artRef = doc(db, "entreprises", state.company.id, "stock", cmd.articleId);
  let blData = null;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(artRef);
      if (!snap.exists() || Number(snap.data().qte) < Number(cmd.qte)) throw new Error("Stock insuffisant.");
      tx.update(artRef, { qte: Number(snap.data().qte) - Number(cmd.qte) });
      blData = {
        ref: "BL-" + Date.now().toString().slice(-6),
        date: new Date().toISOString().slice(0, 10),
        cmdId: cmd.id, clientId: cmd.clientId, clientNom: cmd.clientNom, clientTva: cmd.clientTva !== false,
        articleId: cmd.articleId, articleNom: cmd.articleNom, qte: cmd.qte, montantHT: cmd.montantHT
      };
    });
    await addDoc(collection(db, "entreprises", state.company.id, "bons_enlevement"), blData);
    await updateDoc(doc(db, "entreprises", state.company.id, "commandes", cmd.id), { statut: "livre_en_attente_compta" });
    toast("Bon de livraison établi, stock déduit.");
    await loadData(); renderBonsMagasin(document.getElementById("content"));
  } catch (e) { toast(e.message); }
};

window.__facturerBL = async (blId) => {
  const bl = state.cache.bons.find((b) => b.id === blId);
  if (!bl) return;
  const avecTVA = Boolean(state.company.tvaActive && bl.clientTva !== false);
  const ht = Number(bl.montantHT || 0);
  const tva = avecTVA ? Math.round(ht * TVA_RATE) : 0;
  const ttc = ht + tva;
  const ref = "FAC-" + Date.now().toString().slice(-6);
  await addDoc(collection(db, "entreprises", state.company.id, "factures"), {
    ref, date: new Date().toISOString().slice(0, 10), blId: bl.id,
    clientId: bl.clientId, clientNom: bl.clientNom, montantHT: ht, montantTVA: tva, totalTTC: ttc, paye: 0
  });
  const lignes = avecTVA
    ? [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }, { compte: "443", debit: 0, credit: tva }]
    : [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }];
  await addJournalEntry(state.company.id, ref, `Facture ${ref} — ${bl.clientNom}`, lignes);
  toast(`Facture ${ref} générée & comptabilisée.`);
  await loadData(); state.route = "factures"; renderShellMeta(); renderRoute();
};

function renderStock(el) {
  el.innerHTML = `
    <div class="card"><div class="card-title">Entrée de stock</div>
      <form id="stockForm" class="form-grid">
        <input name="nom" placeholder="Article" required />
        <input name="qte" type="number" min="0" placeholder="Qté" required />
        <input name="seuil" type="number" min="0" value="5" placeholder="Seuil" required />
        <input name="prixAchat" type="number" min="0" placeholder="Achat FCFA" required />
        <input name="prixVente" type="number" min="0" placeholder="Vente HT FCFA" required />
        <button class="btn btn-primary" type="submit">Enregistrer</button>
      </form>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Article</th><th>Qté</th><th>Seuil</th><th>Vente HT</th><th>État</th></tr></thead>
      <tbody>${state.cache.stock.map((p) => {
        const low = Number(p.qte || 0) <= Number(p.seuil || 5);
        return `<tr><td>${p.nom}</td><td>${p.qte}</td><td>${p.seuil}</td><td>${fmtFCFA(p.prixVente)}</td><td><span class="badge ${low ? "badge-warn" : "badge-ok"}">${low ? "Faible" : "OK"}</span></td></tr>`;
      }).join("")}</tbody>
    </table></div></div>
  `;
  document.getElementById("stockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await addDoc(collection(db, "entreprises", state.company.id, "stock"), {
      nom: f.get("nom").trim(), qte: Number(f.get("qte")), seuil: Number(f.get("seuil")),
      prixAchat: Number(f.get("prixAchat")), prixVente: Number(f.get("prixVente"))
    });
    toast("Stock mis à jour."); await loadData(); renderStock(el);
  });
}

function renderFactures(el) {
  const tpl = state.company.invoiceTemplate || { couleur: "#1d63ed", nif: "", adresse: "", pied: "" };
  el.innerHTML = `
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Réf</th><th>Client</th><th>HT</th><th>TVA</th><th>TTC</th><th>Actions</th></tr></thead>
      <tbody>${state.cache.factures.map((f) => {
        const msg = encodeURIComponent(`${state.company.nom} — Facture ${f.ref} : ${fmtFCFA(f.totalTTC)}`);
        return `<tr>
          <td>${f.ref}</td><td>${f.clientNom}</td><td>${fmtFCFA(f.montantHT)}</td><td>${fmtFCFA(f.montantTVA)}</td><td><strong>${fmtFCFA(f.totalTTC)}</strong></td>
          <td>
            <button class="btn btn-sm btn-outline" onclick="window.__previewFacture('${f.id}')">Aperçu / PDF</button>
            <a class="btn btn-sm btn-success" target="_blank" href="https://wa.me/?text=${msg}">WhatsApp</a>
          </td>
        </tr>`;
      }).join("")}</tbody>
    </table></div></div>
  `;
  window.__previewFacture = (id) => {
    const f = state.cache.factures.find((x) => x.id === id);
    if (!f) return;
    openModal(`
      <div class="doc-preview" style="--doc-color:${tpl.couleur || "#1d63ed"}">
        <div class="doc-head">
          <div>
            ${tpl.logo ? `<img src="${tpl.logo}" class="doc-logo" alt="Logo" />` : ""}
            <h3>${state.company.nom}</h3>
            <small>${tpl.adresse || ""} • ${tpl.nif || ""}</small>
          </div>
          <div style="text-align:right;"><strong>FACTURE ${f.ref}</strong><br><small>${f.date || ""}</small></div>
        </div>
        <p><strong>Client :</strong> ${f.clientNom}</p>
        <p style="margin-top:12px;">HT : ${fmtFCFA(f.montantHT)} • TVA : ${fmtFCFA(f.montantTVA)} • <strong>TTC : ${fmtFCFA(f.totalTTC)}</strong></p>
        <p style="margin-top:18px;color:var(--muted);font-size:0.85rem;">${tpl.pied || ""}</p>
      </div>
      <div style="margin-top:14px;display:flex;gap:8px;" class="no-print">
        <button class="btn btn-primary" onclick="window.print()">Imprimer / PDF</button>
        <button class="btn btn-outline" id="closeDoc">Fermer</button>
      </div>
    `);
    document.getElementById("closeDoc").onclick = closeModal;
  };
}

function renderEncaissements(el) {
  el.innerHTML = `
    <div class="card"><form id="encForm" class="form-grid">
      <select name="factureId" required><option value="">Facture...</option>${state.cache.factures.map((f) => `<option value="${f.id}">${f.ref} (${fmtFCFA(f.totalTTC)})</option>`).join("")}</select>
      <select name="mode"><option>Flooz</option><option>T-Money</option><option>Espèces</option><option>Virement</option></select>
      <input name="montant" type="number" min="1" placeholder="Montant FCFA" required />
      <button class="btn btn-primary" type="submit">Encaisser</button>
    </form></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Facture</th><th>Mode</th><th>Montant</th></tr></thead>
      <tbody>${state.cache.encaissements.map((e) => `<tr><td>${e.factureRef}</td><td>${e.mode}</td><td>${fmtFCFA(e.montant)}</td></tr>`).join("")}</tbody>
    </table></div></div>
  `;
  document.getElementById("encForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const fac = state.cache.factures.find((x) => x.id === f.get("factureId"));
    const montant = Number(f.get("montant"));
    const mode = f.get("mode");
    await addDoc(collection(db, "entreprises", state.company.id, "encaissements"), {
      factureId: fac.id, factureRef: fac.ref, clientId: fac.clientId, clientNom: fac.clientNom, mode, montant
    });
    await updateDoc(doc(db, "entreprises", state.company.id, "factures", fac.id), { paye: Number(fac.paye || 0) + montant });
    await addJournalEntry(state.company.id, `ENC-${fac.ref}`, `Encaissement ${mode}`, [
      { compte: mode === "Espèces" ? "571" : "521", debit: montant, credit: 0 },
      { compte: "411", debit: 0, credit: montant }
    ]);
    toast("Encaissement comptabilisé."); await loadData(); renderEncaissements(el);
  });
}

function renderJournal(el) {
  const rows = state.cache.journal;
  const d = rows.reduce((s, r) => s + Number(r.totalDebit || 0), 0);
  const c = rows.reduce((s, r) => s + Number(r.totalCredit || 0), 0);
  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Débit</div><div class="kpi-value">${fmtFCFA(d)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Crédit</div><div class="kpi-value">${fmtFCFA(c)}</div></div>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Pièce</th><th>Libellé</th><th>Total</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${r.date || ""}</td><td>${r.piece || ""}</td><td>${r.libelle || ""}</td><td>${fmtFCFA(r.totalDebit)}</td></tr>`).join("")}</tbody>
    </table></div></div>
  `;
}

function renderClients(el) {
  el.innerHTML = `
    <div class="card"><form id="clientForm" class="form-grid">
      <input name="nom" placeholder="Nom client" required />
      <input name="telephone" placeholder="Téléphone" required />
      <select name="tvaApplicable"><option value="true">TVA 18%</option><option value="false">Sans TVA</option></select>
      <button class="btn btn-primary" type="submit">Ajouter</button>
    </form></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Client</th><th>Téléphone</th><th>Solde</th></tr></thead>
      <tbody>${state.cache.clients.map((c) => {
        const d = state.cache.factures.filter((f) => f.clientId === c.id).reduce((s, f) => s + Number(f.totalTTC || 0), 0);
        const cr = state.cache.encaissements.filter((e) => e.clientId === c.id).reduce((s, e) => s + Number(e.montant || 0), 0);
        return `<tr><td>${c.nom}</td><td>${c.telephone || ""}</td><td>${fmtFCFA(d - cr)}</td></tr>`;
      }).join("")}</tbody>
    </table></div></div>
  `;
  document.getElementById("clientForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await addDoc(collection(db, "entreprises", state.company.id, "clients"), {
      nom: f.get("nom").trim(), telephone: f.get("telephone").trim(), tvaApplicable: f.get("tvaApplicable") === "true"
    });
    toast("Client ajouté."); await loadData(); renderClients(el);
  });
}

function renderRapports(el) {
  const ht = state.cache.factures.reduce((s, f) => s + Number(f.montantHT || 0), 0);
  const tva = state.cache.factures.reduce((s, f) => s + Number(f.montantTVA || 0), 0);
  const cogs = state.cache.bons.reduce((s, b) => {
    const art = state.cache.stock.find((p) => p.id === b.articleId);
    return s + Number(b.qte || 0) * Number(art?.prixAchat || 0);
  }, 0);
  el.innerHTML = `<div class="kpi-grid">
    <div class="kpi-card"><div class="kpi-label">Ventes HT</div><div class="kpi-value">${fmtFCFA(ht)}</div></div>
    <div class="kpi-card"><div class="kpi-label">Bénéfice estimé</div><div class="kpi-value">${fmtFCFA(ht - cogs)}</div></div>
    <div class="kpi-card"><div class="kpi-label">TVA à reverser</div><div class="kpi-value">${fmtFCFA(tva)}</div></div>
  </div>`;
}

function renderModeleDoc(el) {
  const tpl = state.company.invoiceTemplate || { couleur: "#1d63ed", nif: "", adresse: "", pied: "", logo: "" };
  el.innerHTML = `
    <div class="card"><div class="card-title">Personnaliser factures &amp; bons de livraison</div>
      <form id="tplForm" class="form-grid">
        <input name="nif" placeholder="NIF / RCCM" value="${tpl.nif || ""}" />
        <input name="adresse" placeholder="Adresse complète" value="${tpl.adresse || ""}" />
        <input name="couleur" type="color" value="${tpl.couleur || "#1d63ed"}" />
        <input name="pied" placeholder="Mentions / pied de page" value="${tpl.pied || ""}" />
        <input name="logoFile" type="file" accept="image/*" />
        <button class="btn btn-primary" type="submit">Enregistrer modèle</button>
      </form>
    </div>
  `;
  document.getElementById("tplForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    let logo = tpl.logo || "";
    const file = f.get("logoFile");
    if (file && file.size > 0) {
      logo = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
      });
    }
    const nextTpl = { nif: f.get("nif").trim(), adresse: f.get("adresse").trim(), couleur: f.get("couleur"), pied: f.get("pied").trim(), logo };
    await updateDoc(doc(db, "entreprises", state.company.id), { invoiceTemplate: nextTpl });
    state.company.invoiceTemplate = nextTpl;
    toast("Modèle enregistré.");
  });
}

function renderParametres(el) {
  el.innerHTML = `
    <div class="card"><div class="card-title">${state.company.nom}</div>
      <form id="paramsForm" class="form-grid">
        <input name="nom" value="${state.company.nom || ""}" required />
        <input name="telephone" value="${state.company.telephone || ""}" required />
        <select name="tvaActive">
          <option value="true" ${state.company.tvaActive ? "selected" : ""}>TVA 18% activée</option>
          <option value="false" ${!state.company.tvaActive ? "selected" : ""}>Sans TVA</option>
        </select>
        <button class="btn btn-primary" type="submit">Enregistrer</button>
      </form>
    </div>
  `;
  document.getElementById("paramsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await updateDoc(doc(db, "entreprises", state.company.id), {
      nom: f.get("nom").trim(), telephone: f.get("telephone").trim(), tvaActive: f.get("tvaActive") === "true"
    });
    state.company.nom = f.get("nom").trim();
    state.company.telephone = f.get("telephone").trim();
    state.company.tvaActive = f.get("tvaActive") === "true";
    renderShellMeta();
    toast("Paramètres enregistrés.");
  });
}
