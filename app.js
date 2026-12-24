import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateEmail, updatePassword, EmailAuthProvider, reauthenticateWithCredential, signOut
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  query, where, runTransaction, serverTimestamp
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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

// PWA install
let deferredPrompt = null;
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function syncInstall() {
  const hide = isStandalone() || !deferredPrompt;
  document.getElementById("installBtnLogin")?.classList.toggle("hidden", hide);
  document.getElementById("installBtnTop")?.classList.toggle("hidden", hide);
}
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; syncInstall(); });
window.addEventListener("appinstalled", () => { deferredPrompt = null; syncInstall(); toast("Application installée."); });
async function doInstall() { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(() => {}); deferredPrompt = null; syncInstall(); }
document.getElementById("installBtnLogin")?.addEventListener("click", doInstall);
document.getElementById("installBtnTop")?.addEventListener("click", doInstall);
syncInstall();

const state = {
  user: null, profile: null, company: null, isSuper: false,
  route: "dashboard", searchBon: "", searchFac: "", clientFilter: "", deptFilter: "all",
  wiz: { step: 1, count: 3, names: [], items: [] },
  data: { entreprises: [], utilisateurs: [], departements: [], clients: [], produits: [], commandes: [], factures: [], encaissements: [], journal: [], activites: [] }
};

let authErr = "";
const fmt = (n) => `${Math.round(Number(n || 0)).toLocaleString("fr-FR")} FCFA`;
const today = () => new Date().toISOString().slice(0, 10);
const norm = (v) => String(v || "").trim().toLowerCase();
const code = (p) => `${p}-${Math.floor(100000 + Math.random() * 900000)}`;
const esc = (s = "") => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3000);
}
function setErr(msg) {
  authErr = msg || "";
  const box = document.getElementById("loginError");
  box.textContent = authErr;
  box.classList.toggle("hidden", !authErr);
}
function applyColor(c) {
  const v = /^#[0-9a-fA-F]{6}$/.test(c || "") ? c : "#1d63ed";
  document.documentElement.style.setProperty("--brand", v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", v);
}
function openModal(html) { document.getElementById("modalBox").innerHTML = html; document.getElementById("modalBg").classList.remove("hidden"); }
function closeModal() { document.getElementById("modalBg").classList.add("hidden"); document.getElementById("modalBox").innerHTML = ""; }
document.getElementById("modalBg").addEventListener("click", (e) => { if (e.target.id === "modalBg") closeModal(); });
function printDoc(html) {
  const sheet = document.getElementById("printSheet");
  sheet.innerHTML = html; sheet.classList.remove("hidden"); window.print();
  setTimeout(() => { sheet.classList.add("hidden"); sheet.innerHTML = ""; }, 350);
}
async function createAuth(email, password) {
  const sec = initializeApp(firebaseConfig, `sec-${Date.now()}-${Math.random().toString(36).slice(2,6)}`);
  const sa = getAuth(sec);
  try { const cred = await createUserWithEmailAndPassword(sa, norm(email), password); await signOut(sa); return cred.user.uid; }
  finally { await deleteApp(sec).catch(() => {}); }
}

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault(); setErr("");
  const btn = document.getElementById("loginBtn"); btn.disabled = true; btn.textContent = "Connexion...";
  try { await signInWithEmailAndPassword(auth, norm(document.getElementById("loginEmail").value), document.getElementById("loginPassword").value); }
  catch (err) { setErr(err?.code === "auth/invalid-credential" ? "E-mail ou mot de passe incorrect." : (err?.message || "Connexion refusée.")); }
  finally { btn.disabled = false; btn.textContent = "Se connecter"; }
});
document.getElementById("logoutBtn").addEventListener("click", () => signOut(auth));
document.getElementById("burgerBtn").addEventListener("click", () => document.getElementById("sidebar").classList.toggle("open"));

async function getList(ref, label) {
  try { const s = await getDocs(ref); return s.docs.map((d) => ({ id: d.id, ...d.data() })); }
  catch (err) { throw new Error(`[${label}] ${err?.message || err}`); }
}
const subList = (cid, name) => getList(collection(db, "entreprises", cid, name), name);

onAuthStateChanged(auth, async (user) => {
  const loginView = document.getElementById("loginView");
  const appShell = document.getElementById("appShell");
  if (!user) {
    state.user = state.profile = state.company = null; state.isSuper = false;
    applyColor("#1d63ed"); appShell.classList.add("hidden"); loginView.classList.remove("hidden");
    if (authErr) setErr(authErr); syncInstall(); return;
  }
  try {
    const uRef = doc(db, "utilisateurs", user.uid);
    let snap = await getDoc(uRef);
    const isSuper = user.uid === SUPER_ADMIN_UID || norm(user.email) === SUPER_ADMIN_EMAIL || snap.data()?.role === "super_admin";
    if (isSuper && !snap.exists()) {
      await setDoc(uRef, { nom: "Super Admin", email: norm(user.email || SUPER_ADMIN_EMAIL), role: "super_admin", actif: true, createdAt: serverTimestamp() }, { merge: true });
      snap = await getDoc(uRef);
    }
    if (!isSuper && !snap.exists()) { setErr("Profil introuvable."); await signOut(auth); return; }
    const profile = snap.exists() ? { id: snap.id, ...snap.data() } : { id: user.uid, nom: "Super Admin", email: user.email, role: "super_admin", actif: true };
    if (!isSuper && profile.actif === false) { setErr("Compte désactivé."); await signOut(auth); return; }

    let company = null;
    if (!isSuper) {
      if (!profile.entrepriseId) { setErr("Aucune entreprise associée."); await signOut(auth); return; }
      const cSnap = await getDoc(doc(db, "entreprises", profile.entrepriseId));
      if (!cSnap.exists()) { setErr("Entreprise introuvable."); await signOut(auth); return; }
      company = { id: cSnap.id, ...cSnap.data() };
      if (company.statut === "bloque") { setErr("Compte bloqué."); await signOut(auth); return; }
    }

    state.user = user; state.profile = profile; state.company = company; state.isSuper = isSuper;
    state.route = isSuper ? "super" : company?.type === "boutique" ? "boutique"
      : profile.role === "commercial" ? "commercial" : profile.role === "magasinier" ? "magasin"
      : profile.role === "comptable" ? "comptabilite" : "dashboard";

    setErr(""); applyColor(profile.themeColor || company?.docStyle?.couleur || "#1d63ed");
    loginView.classList.add("hidden"); appShell.classList.remove("hidden");
    await loadAll(); renderShell(); renderRoute();
  } catch (err) { setErr(err?.message || "Erreur."); await signOut(auth).catch(() => {}); }
});

async function loadAll() {
  if (state.isSuper) {
    const [entreprises, utilisateurs] = await Promise.all([getList(collection(db, "entreprises"), "entreprises"), getList(collection(db, "utilisateurs"), "utilisateurs")]);
    state.data.entreprises = entreprises; state.data.utilisateurs = utilisateurs; return;
  }
  const cid = state.company.id;
  const [uSnap, departements, clients, produits, commandes, factures, encaissements, journal, activites] = await Promise.all([
    getDocs(query(collection(db, "utilisateurs"), where("entrepriseId", "==", cid))),
    subList(cid, "departements"), subList(cid, "clients"), subList(cid, "produits"),
    subList(cid, "commandes"), subList(cid, "factures"), subList(cid, "encaissements"),
    subList(cid, "journal"), subList(cid, "activites")
  ]);
  state.data = { utilisateurs: uSnap.docs.map((d) => ({ id: d.id, ...d.data() })), departements, clients, produits, commandes, factures, encaissements, journal, activites };
}

const logAct = (cid, departement, texte) => addDoc(collection(db, "entreprises", cid, "activites"), {
  departement, texte, auteur: state.profile?.nom || state.user?.email || "Utilisateur", date: new Date().toLocaleString("fr-FR"), createdAt: serverTimestamp()
});

async function addEntry(cid, piece, libelle, lignes) {
  const d = lignes.reduce((s, l) => s + Number(l.debit || 0), 0);
  const c = lignes.reduce((s, l) => s + Number(l.credit || 0), 0);
  if (d !== c) throw new Error("Écriture déséquilibrée.");
  await addDoc(collection(db, "entreprises", cid, "journal"), { date: today(), piece, libelle, lignes, totalDebit: d, totalCredit: c, createdAt: serverTimestamp() });
}

function grandLivre(journal = []) {
  const m = new Map();
  for (const r of journal) for (const l of (r.lignes || [])) {
    const cur = m.get(l.compte) || { compte: l.compte, debit: 0, credit: 0 };
    cur.debit += Number(l.debit || 0); cur.credit += Number(l.credit || 0);
    m.set(l.compte, cur);
  }
  return [...m.values()].sort((a, b) => a.compte.localeCompare(b.compte));
}

function navItems() {
  if (state.isSuper) return [{ id: "super", label: "Entreprises & Boutiques" }, { id: "params", label: "Paramètres" }];
  const role = state.profile?.role;
  const pMag = state.data.commandes.filter((c) => c.statut === "en_attente_magasin").length;
  const pFac = state.data.commandes.filter((c) => c.statut === "valide_magasin" && !c.factureGeneree).length;
  if (state.company?.type === "boutique") return [
    { id: "boutique", label: "Tableau de bord", n: pMag + pFac },
    { id: "compta_livre", label: "Journal & Grand Livre" },
    { id: "doc_style", label: "Factures & Bons" },
    { id: "params", label: "Paramètres" }
  ];
  if (role === "commercial") return [{ id: "commercial", label: "Commercial" }, { id: "params", label: "Paramètres" }];
  if (role === "magasinier") return [{ id: "magasin", label: "Magasin", n: pMag }, { id: "params", label: "Paramètres" }];
  if (role === "comptable") return [{ id: "comptabilite", label: "Comptabilité", n: pFac }, { id: "params", label: "Paramètres" }];
  return [
    { id: "dashboard", label: "Supervision Patron" },
    { id: "departements", label: "Départements" },
    { id: "doc_style", label: "Factures & Bons" },
    { id: "params", label: "Paramètres" }
  ];
}

function renderShell() {
  const p = state.profile || {};
  document.getElementById("orgBadge").textContent = state.isSuper ? "Super Admin" : `${state.company?.nom} • ${state.company?.type === "boutique" ? "Boutique" : "Entreprise"}`;
  document.getElementById("userName").textContent = p.nom || state.user?.email || "";
  document.getElementById("userRole").textContent = state.isSuper ? "Super Admin" : p.role || "";
  const av = document.getElementById("userAvatar");
  if (p.photo) { av.src = p.photo; av.classList.remove("hidden"); } else av.classList.add("hidden");
  const nav = document.getElementById("navList"); nav.innerHTML = "";
  for (const it of navItems()) {
    const b = document.createElement("button"); b.type = "button";
    b.className = `nav-btn ${state.route === it.id ? "active" : ""}`;
    b.innerHTML = `<span>${esc(it.label)}</span>${it.n ? `<span class="badge-n">${it.n}</span>` : ""}`;
    b.onclick = () => { state.route = it.id; document.getElementById("sidebar").classList.remove("open"); renderShell(); renderRoute(); };
    nav.appendChild(b);
  }
}

function renderRoute() {
  const el = document.getElementById("content");
  const titles = { super: "Entreprises & Boutiques", dashboard: "Supervision Patron", departements: "Départements", boutique: "Dashboard Boutique", commercial: "Commercial", magasin: "Magasin", comptabilite: "Comptabilité", compta_livre: "Journal & Grand Livre", doc_style: "Factures & Bons", params: "Paramètres" };
  document.getElementById("pageTitle").textContent = titles[state.route] || "Gestion";
  ({ super: renderSuper, dashboard: renderPatron, departements: renderDepts, boutique: renderBoutique, commercial: renderCommercial, magasin: renderMagasin, comptabilite: renderCompta, compta_livre: renderCompta, doc_style: renderDocStyle, params: renderParams }[state.route] || renderPatron)(el);
}

function salesBars(factures = []) {
  const map = new Map();
  for (const f of factures) map.set(f.date || today(), (map.get(f.date || today()) || 0) + Number(f.ttc || 0));
  const rows = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-6);
  const max = Math.max(1, ...rows.map(([, v]) => v));
  return rows.length ? rows.map(([d, v]) => `<div class="bar"><span>${esc(d.slice(5))}</span><div class="bar-bg"><div class="bar-fg" style="width:${Math.round(v/max*100)}%"></div></div><strong>${fmt(v)}</strong></div>`).join("") : `<p class="muted">Aucune vente.</p>`;
}

function renderSuper(el) {
  const list = state.data.entreprises;
  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Créer une Entreprise ou une Boutique</div>
      <form id="orgForm" class="form-grid">
        <input name="nom" placeholder="Nom" required />
        <select name="type"><option value="entreprise">Entreprise (avec départements)</option><option value="boutique">Boutique (tout-en-un)</option></select>
        <select name="pack"><option value="5000">5 000 FCFA</option><option value="15000">15 000 FCFA</option><option value="25000">25 000 FCFA</option></select>
        <input name="patron" placeholder="Nom du Patron" required />
        <input name="email" type="email" placeholder="E-mail initial" required />
        <input name="password" type="password" minlength="6" placeholder="Mot de passe initial" required />
        <button class="btn primary" type="submit">Créer</button>
      </form>
    </div>
    <div class="card"><div class="table-wrap"><table><thead><tr><th>Nom</th><th>Type</th><th>Pack</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
      ${list.map((c) => `<tr><td><strong>${esc(c.nom)}</strong></td><td>${esc(c.type)}</td><td>${fmt(c.pack)}</td><td><span class="chip ${c.statut === "bloque" ? "err" : "ok"}">${c.statut === "bloque" ? "Bloqué" : "Actif"}</span></td><td><button class="btn sm warn" data-t="${c.id}">${c.statut === "bloque" ? "Activer" : "Bloquer"}</button> <button class="btn sm err" data-d="${c.id}">Suppr.</button></td></tr>`).join("")}
    </tbody></table></div></div>`;
  document.getElementById("orgForm").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const email = norm(f.get("email")); const uid = await createAuth(email, String(f.get("password")));
    const ref = await addDoc(collection(db, "entreprises"), { nom: String(f.get("nom")).trim(), type: String(f.get("type")), pack: Number(f.get("pack")), email, statut: "actif", docStyle: { nom: String(f.get("nom")).trim(), couleur: "#1d63ed" }, createdAt: serverTimestamp() });
    await setDoc(doc(db, "utilisateurs", uid), { nom: String(f.get("patron")).trim(), email, role: "patron", entrepriseId: ref.id, actif: true });
    toast("Compte créé."); await loadAll(); renderSuper(el);
  };
  el.querySelectorAll("[data-t]").forEach((b) => b.onclick = async () => { const c = list.find((x) => x.id === b.dataset.t); await updateDoc(doc(db, "entreprises", c.id), { statut: c.statut === "bloque" ? "actif" : "bloque" }); await loadAll(); renderSuper(el); });
  el.querySelectorAll("[data-d]").forEach((b) => b.onclick = async () => { if (!confirm("Supprimer ?")) return; await deleteDoc(doc(db, "entreprises", b.dataset.d)); await loadAll(); renderSuper(el); });
}

function renderPatron(el) {
  const { factures, produits, clients, departements, activites } = state.data;
  const ca = factures.reduce((s, f) => s + Number(f.ttc || 0), 0);
  const due = factures.reduce((s, f) => s + Number(f.reste || 0), 0);
  const stock = produits.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prix || 0), 0);
  const qC = norm(state.clientFilter);
  const top = clients.filter((c) => !qC || norm(c.nom).includes(qC)).map((c) => ({ nom: c.nom, v: factures.filter((f) => f.clientId === c.id).reduce((s, f) => s + Number(f.ttc || 0), 0) })).sort((a, b) => b.v - a.v).slice(0, 5);
  const maxC = Math.max(1, ...top.map((x) => x.v));
  const acts = activites.filter((a) => state.deptFilter === "all" || a.departement === state.deptFilter);

  el.innerHTML = `
    <div class="kpis">
      <div class="kpi"><small>Ventes TTC</small><strong>${fmt(ca)}</strong></div>
      <div class="kpi"><small>Créances</small><strong>${fmt(due)}</strong></div>
      <div class="kpi"><small>Stock</small><strong>${fmt(stock)}</strong></div>
      <div class="kpi"><small>Départements</small><strong>${departements.length}</strong></div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-title" style="margin-bottom:8px;">Évolution des ventes</div>${salesBars(factures)}</div>
      <div class="card">
        <div class="card-head"><div class="card-title">Clients</div><input id="fClient" placeholder="Filtrer..." value="${esc(state.clientFilter)}" style="max-width:160px;" /></div>
        ${top.map((c) => `<div class="bar"><span>${esc(c.nom)}</span><div class="bar-bg"><div class="bar-fg" style="width:${Math.round(c.v/maxC*100)}%"></div></div><strong>${fmt(c.v)}</strong></div>`).join("") || `<p class="muted">Aucun client.</p>`}
      </div>
    </div>
    <div class="card">
      <div class="card-head">
        <div class="card-title">Mouvements par département</div>
        <select id="fDept" style="max-width:200px;"><option value="all">Tous</option>${departements.map((d) => `<option value="${esc(d.nom)}" ${state.deptFilter === d.nom ? "selected" : ""}>${esc(d.nom)}</option>`).join("")}</select>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Date</th><th>Département</th><th>Mouvement</th></tr></thead><tbody>
        ${acts.slice().reverse().slice(0, 20).map((a) => `<tr><td>${esc(a.date || "")}</td><td><span class="chip info">${esc(a.departement || "")}</span></td><td>${esc(a.texte || "")}</td></tr>`).join("")}
      </tbody></table></div>
    </div>`;
  el.querySelector("#fClient")?.addEventListener("input", (e) => { state.clientFilter = e.target.value; renderPatron(el); });
  el.querySelector("#fDept")?.addEventListener("change", (e) => { state.deptFilter = e.target.value; renderPatron(el); });
}

function renderDepts(el) {
  const cid = state.company.id;
  const { departements, utilisateurs } = state.data;
  el.innerHTML = `
    <div class="card">
      <div class="card-title" style="margin-bottom:10px;">Créer un département et son responsable</div>
      <form id="deptForm" class="form-grid">
        <input name="dept" placeholder="Nom du département" required />
        <select name="role"><option value="commercial">Commercial</option><option value="magasinier">Magasin</option><option value="comptable">Comptabilité</option></select>
        <input name="nom" placeholder="Nom du responsable" required />
        <input name="email" type="email" placeholder="E-mail initial" required />
        <input name="password" type="password" minlength="6" placeholder="Mot de passe initial" required />
        <button class="btn primary" type="submit">Créer</button>
      </form>
    </div>
    <div class="card"><div class="table-wrap"><table><thead><tr><th>Département</th><th>Responsable</th><th>E-mail</th><th>Rôle</th></tr></thead><tbody>
      ${departements.map((d) => { const u = utilisateurs.find((x) => x.departement === d.nom); return `<tr><td><strong>${esc(d.nom)}</strong></td><td>${esc(u?.nom || "—")}</td><td>${esc(u?.email || "—")}</td><td>${esc(u?.role || "")}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
  document.getElementById("deptForm").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const dept = String(f.get("dept")).trim(); const email = norm(f.get("email"));
    const uid = await createAuth(email, String(f.get("password")));
    await addDoc(collection(db, "entreprises", cid, "departements"), { nom: dept });
    await setDoc(doc(db, "utilisateurs", uid), { nom: String(f.get("nom")).trim(), email, role: String(f.get("role")), departement: dept, entrepriseId: cid, actif: true });
    await logAct(cid, "Direction", `Département ${dept} créé`);
    toast("Département créé."); await loadAll(); renderDepts(el);
  };
}

function renderCommercial(el, add = false) {
  const cid = state.company.id;
  const { clients, produits, commandes } = state.data;
  const q = norm(state.searchBon);
  const rows = commandes.filter((c) => !q || norm(c.bonNum).includes(q) || norm(c.clientNom).includes(q));
  const html = `
    <div class="grid-2">
      <div class="card"><div class="card-title" style="margin-bottom:8px;">Nouveau client</div>
        <form id="cForm" class="form-grid"><input name="nom" placeholder="Nom" required /><input name="tel" placeholder="Téléphone" /><select name="tva"><option value="true">TVA 18%</option><option value="false">Sans TVA</option></select><button class="btn primary" type="submit">Ajouter</button></form>
      </div>
      <div class="card"><div class="card-title" style="margin-bottom:8px;">Bon d'enlèvement</div>
        <form id="bForm" class="form-grid">
          <select name="cid" required><option value="">Client...</option>${clients.map((c) => `<option value="${c.id}">${esc(c.nom)}</option>`).join("")}</select>
          <select name="pid" required><option value="">Produit...</option>${produits.map((p) => `<option value="${p.id}">${esc(p.nom)} (${p.qte})</option>`).join("")}</select>
          <input name="qte" type="number" min="1" value="1" required /><button class="btn ok" type="submit">Générer BON</button>
        </form>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><div class="card-title">Bons</div><input id="sBonC" placeholder="Rechercher BON..." value="${esc(state.searchBon)}" style="max-width:220px;" /></div>
      <div class="table-wrap"><table><thead><tr><th>Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th>HT</th><th>État</th><th></th></tr></thead><tbody>
        ${rows.map((c) => `<tr><td><strong>${esc(c.bonNum)}</strong></td><td>${esc(c.clientNom)}</td><td>${esc(c.prodNom)}</td><td>${c.qte}</td><td>${fmt(c.ht)}</td><td><span class="chip ${c.statut === "valide_magasin" ? "ok" : "warn"}">${esc(c.statut)}</span></td><td><button class="btn sm ghost" data-pb="${c.id}">Imprimer</button></td></tr>`).join("")}
      </tbody></table></div>
    </div>`;
  if (add) el.innerHTML += html; else el.innerHTML = html;
  el.querySelector("#sBonC")?.addEventListener("input", (e) => { state.searchBon = e.target.value; renderRoute(); });
  el.querySelector("#cForm").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); await addDoc(collection(db, "entreprises", cid, "clients"), { nom: String(f.get("nom")).trim(), tel: String(f.get("tel") || ""), assujettiTVA: f.get("tva") === "true" }); await logAct(cid, "Commercial", `Client ${f.get("nom")}`); await loadAll(); renderRoute(); };
  el.querySelector("#bForm").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const cl = clients.find((x) => x.id === f.get("cid")); const pr = produits.find((x) => x.id === f.get("pid")); const qte = Number(f.get("qte") || 0);
    if (!cl || !pr || qte <= 0) return; if (Number(pr.qte || 0) < qte) return toast("Stock insuffisant.");
    const bonNum = code("BON");
    await addDoc(collection(db, "entreprises", cid, "commandes"), { bonNum, date: today(), clientId: cl.id, clientNom: cl.nom, assujettiTVA: Boolean(cl.assujettiTVA), prodId: pr.id, prodNom: pr.nom, qte, prix: Number(pr.prix || 0), ht: qte * Number(pr.prix || 0), statut: "en_attente_magasin", factureGeneree: false });
    await logAct(cid, "Commercial", `Bon ${bonNum}`); toast(`${bonNum} envoyé au Magasin.`); await loadAll(); renderShell(); renderRoute();
  };
  el.querySelectorAll("[data-pb]").forEach((b) => b.onclick = () => { const c = commandes.find((x) => x.id === b.dataset.pb); const st = state.company.docStyle || {}; printDoc(`<div class="doc"><div class="doc-head"><div><h2>${esc(st.nom || state.company.nom)}</h2><small>${esc(st.adresse || "")}</small></div><div><strong>${esc(c.bonNum)}</strong><br/>${esc(c.date)}</div></div><p>Client : <strong>${esc(c.clientNom)}</strong></p><p>${esc(c.prodNom)} × ${c.qte} = <strong>${fmt(c.ht)}</strong></p><div class="doc-foot">${esc(st.mentions || "")}</div></div>`); });
}

function renderMagasin(el, add = false) {
  const cid = state.company.id;
  const { produits, commandes } = state.data;
  const q = norm(state.searchBon);
  const pending = commandes.filter((c) => c.statut === "en_attente_magasin" && (!q || norm(c.bonNum).includes(q)));
  const w = state.wiz;
  const html = `
    <div class="card">
      <div class="card-head"><div class="card-title">Sorties de stock à valider</div><input id="sBonM" placeholder="Rechercher BON..." value="${esc(state.searchBon)}" style="max-width:220px;" /></div>
      <div class="table-wrap"><table><thead><tr><th>Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th></th></tr></thead><tbody>
        ${pending.map((c) => `<tr><td><strong>${esc(c.bonNum)}</strong></td><td>${esc(c.clientNom)}</td><td>${esc(c.prodNom)}</td><td>${c.qte}</td><td><button class="btn sm ok" data-v="${c.id}">Valider</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Aucun bon.</td></tr>`}
      </tbody></table></div>
    </div>
    <div class="card"><div class="card-title" style="margin-bottom:8px;">Stock de départ (Étape ${w.step}/3)</div><div id="wiz"></div></div>
    <div class="card"><div class="table-wrap"><table><thead><tr><th>Produit</th><th>Qté</th><th>Prix</th><th></th></tr></thead><tbody>
      ${produits.map((p) => `<tr><td><strong>${esc(p.nom)}</strong></td><td>${p.qte}</td><td>${fmt(p.prix)}</td><td><button class="btn sm err" data-dp="${p.id}">Suppr.</button></td></tr>`).join("")}
    </tbody></table></div></div>`;
  if (add) el.innerHTML += html; else el.innerHTML = html;
  el.querySelector("#sBonM")?.addEventListener("input", (e) => { state.searchBon = e.target.value; renderRoute(); });
  el.querySelectorAll("[data-v]").forEach((b) => b.onclick = async () => {
    const cmd = commandes.find((x) => x.id === b.dataset.v);
    await runTransaction(db, async (tx) => {
      const cRef = doc(db, "entreprises", cid, "commandes", cmd.id); const pRef = doc(db, "entreprises", cid, "produits", cmd.prodId);
      const [cS, pS] = await Promise.all([tx.get(cRef), tx.get(pRef)]);
      if (cS.data().statut !== "en_attente_magasin") throw new Error("Déjà validé.");
      const next = Number(pS.data().qte || 0) - Number(cS.data().qte || 0);
      if (next < 0) throw new Error("Stock insuffisant.");
      tx.update(pRef, { qte: next }); tx.update(cRef, { statut: "valide_magasin", valideLe: today() });
    });
    await logAct(cid, "Magasin", `Validé ${cmd.bonNum}`); toast("Stock mis à jour."); await loadAll(); renderShell(); renderRoute();
  });
  const wiz = el.querySelector("#wiz");
  if (w.step === 1) { wiz.innerHTML = `<div class="form-grid"><input id="wc" type="number" min="1" max="30" value="${w.count}" /><button id="wn1" class="btn primary">Suivant</button></div>`; wiz.querySelector("#wn1").onclick = () => { w.count = Math.max(1, Number(wiz.querySelector("#wc").value || 1)); w.names = Array.from({ length: w.count }, (_, i) => w.names[i] || ""); w.step = 2; renderRoute(); }; }
  else if (w.step === 2) { wiz.innerHTML = `<div class="form-grid">${w.names.map((n, i) => `<input class="wn" value="${esc(n)}" placeholder="Produit ${i+1}" />`).join("")}</div><div class="row mt-8"><button id="wb2" class="btn ghost">Retour</button><button id="wn2" class="btn primary">Suivant</button></div>`; wiz.querySelector("#wb2").onclick = () => { w.step = 1; renderRoute(); }; wiz.querySelector("#wn2").onclick = () => { w.names = [...wiz.querySelectorAll(".wn")].map((x, i) => x.value.trim() || `Produit ${i+1}`); w.items = w.names.map((nom, i) => ({ nom, qte: w.items[i]?.qte ?? 10, prix: w.items[i]?.prix ?? 1000 })); w.step = 3; renderRoute(); }; }
  else { wiz.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Produit</th><th>Qté</th><th>Prix</th></tr></thead><tbody>${w.items.map((it) => `<tr><td>${esc(it.nom)}</td><td><input class="wq" type="number" min="0" value="${it.qte}" /></td><td><input class="wp" type="number" min="0" value="${it.prix}" /></td></tr>`).join("")}</tbody></table></div><div class="row mt-8"><button id="wb3" class="btn ghost">Retour</button><button id="ws" class="btn ok">Enregistrer</button></div>`; wiz.querySelector("#wb3").onclick = () => { w.step = 2; renderRoute(); }; wiz.querySelector("#ws").onclick = async () => { const qs = [...wiz.querySelectorAll(".wq")]; const ps = [...wiz.querySelectorAll(".wp")]; for (let i = 0; i < w.items.length; i++) await addDoc(collection(db, "entreprises", cid, "produits"), { nom: w.items[i].nom, qte: Number(qs[i].value || 0), prix: Number(ps[i].value || 0), seuil: 5 }); await logAct(cid, "Magasin", `Stock départ (${w.items.length})`); state.wiz = { step: 1, count: 3, names: [], items: [] }; toast("Stock enregistré."); await loadAll(); renderRoute(); }; }
  el.querySelectorAll("[data-dp]").forEach((b) => b.onclick = async () => { await deleteDoc(doc(db, "entreprises", cid, "produits", b.dataset.dp)); await loadAll(); renderRoute(); });
}

function renderCompta(el, add = false) {
  const cid = state.company.id;
  const { commandes, factures, journal } = state.data;
  const qB = norm(state.searchBon); const qF = norm(state.searchFac);
  const bons = commandes.filter((c) => c.statut === "valide_magasin" && (!qB || norm(c.bonNum).includes(qB)));
  const facs = factures.filter((f) => !qF || norm(f.facNum).includes(qF) || norm(f.clientNom).includes(qF));
  const gl = grandLivre(journal);
  const html = `
    <div class="card">
      <div class="card-head"><div class="card-title">Bons validés à facturer</div><input id="sBonK" placeholder="BON..." value="${esc(state.searchBon)}" style="max-width:200px;" /></div>
      <div class="table-wrap"><table><thead><tr><th>Bon</th><th>Client</th><th>HT</th><th></th></tr></thead><tbody>
        ${bons.map((b) => `<tr><td><strong>${esc(b.bonNum)}</strong></td><td>${esc(b.clientNom)}</td><td>${fmt(b.ht)}</td><td><button class="btn sm primary" data-gf="${b.id}">${b.factureGeneree ? "Refaire facture" : "Facturer"}</button></td></tr>`).join("")}
      </tbody></table></div>
    </div>
    <div class="card">
      <div class="card-head"><div class="card-title">Factures</div><input id="sFacK" placeholder="FAC-..." value="${esc(state.searchFac)}" style="max-width:200px;" /></div>
      <div class="table-wrap"><table><thead><tr><th>Facture</th><th>Client</th><th>TTC</th><th>Reste</th><th></th></tr></thead><tbody>
        ${facs.map((f) => `<tr><td><strong>${esc(f.facNum)}</strong></td><td>${esc(f.clientNom)}</td><td>${fmt(f.ttc)}</td><td>${fmt(f.reste)}</td><td><button class="btn sm ghost" data-pf="${f.id}">Imprimer</button> ${Number(f.reste) > 0 ? `<button class="btn sm ok" data-pay="${f.id}">Régler</button>` : `<span class="chip ok">Soldée</span>`}</td></tr>`).join("")}
      </tbody></table></div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-title" style="margin-bottom:8px;">Journal SYSCOHADA</div><div class="table-wrap"><table><thead><tr><th>Pièce</th><th>Libellé</th><th>Montant</th></tr></thead><tbody>${journal.slice().reverse().map((r) => `<tr><td>${esc(r.piece)}</td><td>${esc(r.libelle)}</td><td>${fmt(r.totalDebit)}</td></tr>`).join("")}</tbody></table></div></div>
      <div class="card"><div class="card-title" style="margin-bottom:8px;">Grand Livre</div><div class="table-wrap"><table><thead><tr><th>Compte</th><th>Débit</th><th>Crédit</th></tr></thead><tbody>${gl.map((g) => `<tr><td><strong>${esc(g.compte)}</strong></td><td>${fmt(g.debit)}</td><td>${fmt(g.credit)}</td></tr>`).join("")}</tbody></table></div></div>
    </div>`;
  if (add) el.innerHTML += html; else el.innerHTML = html;
  el.querySelector("#sBonK")?.addEventListener("input", (e) => { state.searchBon = e.target.value; renderRoute(); });
  el.querySelector("#sFacK")?.addEventListener("input", (e) => { state.searchFac = e.target.value; renderRoute(); });
  el.querySelectorAll("[data-gf]").forEach((b) => b.onclick = async () => {
    const bon = commandes.find((x) => x.id === b.dataset.gf); const ht = Number(bon.ht || 0); const tva = bon.assujettiTVA ? Math.round(ht * TVA_RATE) : 0; const ttc = ht + tva; const facNum = code("FAC");
    await addDoc(collection(db, "entreprises", cid, "factures"), { facNum, bonNum: bon.bonNum, date: today(), clientId: bon.clientId, clientNom: bon.clientNom, ht, tva, ttc, paye: 0, reste: ttc });
    await addEntry(cid, facNum, `${facNum} — ${bon.clientNom}`, bon.assujettiTVA ? [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }, { compte: "443", debit: 0, credit: tva }] : [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }]);
    await updateDoc(doc(db, "entreprises", cid, "commandes", bon.id), { factureGeneree: true });
    await logAct(cid, "Comptabilité", `Facture ${facNum}`); toast(`${facNum} générée.`); await loadAll(); renderShell(); renderRoute();
  });
  el.querySelectorAll("[data-pf]").forEach((b) => b.onclick = () => { const f = factures.find((x) => x.id === b.dataset.pf); const st = state.company.docStyle || {}; printDoc(`<div class="doc"><div class="doc-head"><div><h2>${esc(st.nom || state.company.nom)}</h2><small>${esc(st.adresse || "")}</small></div><div><strong>${esc(f.facNum)}</strong><br/>${esc(f.date)}</div></div><p>Client : <strong>${esc(f.clientNom)}</strong> • Bon : ${esc(f.bonNum)}</p><p>TTC : <strong>${fmt(f.ttc)}</strong> • Reste : ${fmt(f.reste)}</p><div class="doc-foot">${esc(st.mentions || "")}</div></div>`); });
  el.querySelectorAll("[data-pay]").forEach((b) => b.onclick = () => {
    const f = factures.find((x) => x.id === b.dataset.pay); const max = Number(f.reste || 0);
    openModal(`<h3>Régler ${esc(f.facNum)}</h3><form id="pf" class="form-grid" style="margin-top:10px;"><input name="m" type="number" min="1" max="${max}" value="${max}" required /><select name="mode"><option>Espèces</option><option>Flooz</option><option>T-Money</option><option>Virement</option></select><button class="btn ok" type="submit">Encaisser</button></form>`);
    document.getElementById("pf").onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); const m = Math.min(max, Number(fd.get("m") || 0)); const mode = String(fd.get("mode")); const cp = mode === "Espèces" ? "571" : "521";
      await addDoc(collection(db, "entreprises", cid, "encaissements"), { facNum: f.facNum, clientNom: f.clientNom, mode, montant: m, date: today() });
      await updateDoc(doc(db, "entreprises", cid, "factures", f.id), { paye: Number(f.paye || 0) + m, reste: Math.max(0, max - m) });
      await addEntry(cid, `REG-${f.facNum}`, `${mode} — ${f.facNum}`, [{ compte: cp, debit: m, credit: 0 }, { compte: "411", debit: 0, credit: m }]);
      closeModal(); toast("Règlement enregistré."); await loadAll(); renderRoute(); };
  });
}

function renderBoutique(el) {
  const { factures, produits } = state.data;
  el.innerHTML = `<div class="kpis"><div class="kpi"><small>Ventes TTC</small><strong>${fmt(factures.reduce((s, f) => s + Number(f.ttc || 0), 0))}</strong></div><div class="kpi"><small>Stock</small><strong>${fmt(produits.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prix || 0), 0))}</strong></div></div><div class="card">${salesBars(factures)}</div>`;
  renderCommercial(el, true); renderMagasin(el, true); renderCompta(el, true);
}

function renderDocStyle(el) {
  const cid = state.company.id; const st = state.company.docStyle || {};
  el.innerHTML = `<div class="card"><form id="sf" class="form-grid"><input name="nom" value="${esc(st.nom || state.company.nom)}" placeholder="En-tête" /><input name="adresse" value="${esc(st.adresse || "")}" placeholder="Adresse" /><input name="couleur" type="color" value="${esc(st.couleur || "#1d63ed")}" /><textarea name="mentions" placeholder="Mentions">${esc(st.mentions || "")}</textarea><button class="btn primary" type="submit">Enregistrer</button></form></div>`;
  document.getElementById("sf").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); const docStyle = { nom: String(f.get("nom")).trim(), adresse: String(f.get("adresse")).trim(), couleur: String(f.get("couleur") || "#1d63ed"), mentions: String(f.get("mentions")).trim() }; await updateDoc(doc(db, "entreprises", cid), { docStyle }); state.company.docStyle = docStyle; applyColor(docStyle.couleur); toast("Enregistré."); };
}

function renderParams(el) {
  const p = state.profile || {};
  el.innerHTML = `<div class="grid-2">
    <div class="card"><div class="card-title" style="margin-bottom:8px;">Profil &amp; couleur</div><form id="prf" class="form-grid"><input name="nom" value="${esc(p.nom || "")}" required /><input name="photo" value="${esc(p.photo || "")}" placeholder="URL photo" /><input name="themeColor" type="color" value="${esc(p.themeColor || "#1d63ed")}" /><button class="btn primary" type="submit">Enregistrer</button></form></div>
    <div class="card"><div class="card-title" style="margin-bottom:8px;">Connexion modifiable</div><form id="af" class="form-grid"><input name="cur" type="password" placeholder="Mot de passe actuel" required /><input name="email" type="email" value="${esc(state.user.email)}" required /><input name="pwd" type="password" minlength="6" placeholder="Nouveau mot de passe" /><button class="btn ok" type="submit">Mettre à jour</button></form></div>
  </div>`;
  document.getElementById("prf").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); const patch = { nom: String(f.get("nom")).trim(), photo: String(f.get("photo") || "").trim(), themeColor: String(f.get("themeColor") || "#1d63ed") }; await updateDoc(doc(db, "utilisateurs", state.user.uid), patch); state.profile = { ...state.profile, ...patch }; applyColor(patch.themeColor); renderShell(); toast("Profil mis à jour."); };
  document.getElementById("af").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); try { await reauthenticateWithCredential(state.user, EmailAuthProvider.credential(state.user.email, String(f.get("cur")))); const em = norm(f.get("email")); if (em !== norm(state.user.email)) { await updateEmail(state.user, em); await updateDoc(doc(db, "utilisateurs", state.user.uid), { email: em }); } if (String(f.get("pwd")).length >= 6) await updatePassword(state.user, String(f.get("pwd"))); toast("Connexion mise à jour."); e.target.reset(); } catch (err) { toast(err?.message || "Erreur."); } };
}
