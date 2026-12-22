import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc,
  serverTimestamp, runTransaction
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
const PACK_PRICES = { 5000: "5 000 FCFA / mois", 15000: "15 000 FCFA / mois", 25000: "25 000 FCFA / mois" };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const state = {
  user: null,
  profile: null,
  company: null,
  route: "dashboard",
  deferredPrompt: null,
  cache: {
    entreprises: [], clients: [], stock: [], bons: [], factures: [], encaissements: [], journal: []
  }
};

const fmtFCFA = (n) => `${Number(n || 0).toLocaleString("fr-FR")} FCFA`;

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3500);
}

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

// PWA INSTALL
const INSTALL_KEY = "gestion_installed_v2";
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

async function handleInstallClick() {
  if (!state.deferredPrompt) return;
  state.deferredPrompt.prompt();
  const res = await state.deferredPrompt.userChoice;
  if (res.outcome === "accepted") localStorage.setItem(INSTALL_KEY, "1");
  state.deferredPrompt = null;
  refreshInstallUI();
}

document.getElementById("installBtnLogin").addEventListener("click", handleInstallClick);
document.getElementById("installBtnTop").addEventListener("click", handleInstallClick);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

// LOGIN
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearLoginError();
  const btn = document.getElementById("loginSubmitBtn");
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  btn.disabled = true;
  btn.textContent = "Connexion...";
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    showLoginError("Identifiants incorrects ou compte introuvable.");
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
    refreshInstallUI();
    return;
  }

  try {
    state.user = user;
    const profSnap = await getDoc(doc(db, "utilisateurs", user.uid));
    if (!profSnap.exists()) {
      showLoginError("Profil Firestore manquant pour cet utilisateur.");
      await signOut(auth);
      return;
    }

    state.profile = { id: profSnap.id, ...profSnap.data() };
    const isSuper = user.uid === SUPER_ADMIN_UID || state.profile.role === "super_admin";

    if (!isSuper) {
      if (!state.profile.actif) {
        showLoginError("Compte désactivé.");
        await signOut(auth);
        return;
      }
      const compSnap = await getDoc(doc(db, "entreprises", state.profile.entrepriseId));
      if (!compSnap.exists() || compSnap.data().statut !== "actif") {
        showLoginError("Entreprise inactive ou bloquée.");
        await signOut(auth);
        return;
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

    if (state.profile.role === "super_admin") state.route = "super_admin";
    else if (state.profile.role === "comptable") state.route = "journal";
    else if (state.profile.role === "magasinier") state.route = "stock";
    else if (state.profile.role === "caissier") state.route = "encaissements";
    else state.route = "dashboard";

    renderShellMeta();
    await loadData();
    renderRoute();
  } catch (err) {
    showLoginError("Erreur d'accès Firestore : vérifiez les règles.");
    await signOut(auth);
  }
});

function renderShellMeta() {
  const r = state.profile.role;
  document.getElementById("userInfoName").textContent = state.profile.nom || state.profile.email;
  document.getElementById("userInfoRole").textContent = r;
  document.getElementById("companyBadge").textContent = r === "super_admin" ? "Administration" : state.company.nom;
  document.getElementById("topbarCompany").textContent = r === "super_admin" ? "FCFA" : (state.company.tvaActive ? "FCFA • TVA 18%" : "FCFA");

  const menus = {
    super_admin: [["super_admin", "Entreprises"]],
    patron: [
      ["dashboard", "Dashboard"],
      ["journal", "Journal SYSCOHADA"],
      ["clients", "Clients"],
      ["stock", "Stock"],
      ["bons", "Bons d'enlèvement"],
      ["factures", "Factures"],
      ["encaissements", "Encaissements"],
      ["rapports", "Rapports"],
      ["utilisateurs", "Utilisateurs"],
      ["parametres", "Paramètres"]
    ],
    comptable: [["journal", "Journal SYSCOHADA"], ["rapports", "Balance & Rapports"], ["factures", "Factures"], ["clients", "Clients"]],
    magasinier: [["stock", "Stock"], ["bons", "Bons d'enlèvement"]],
    caissier: [["encaissements", "Encaissements"], ["factures", "Factures"], ["clients", "Clients"]]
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
  const readSub = async (name) => {
    const snap = await getDocs(collection(db, "entreprises", cid, name));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };
  const [clients, stock, bons, factures, encaissements, journal] = await Promise.all([
    readSub("clients"), readSub("stock"), readSub("bons_enlevement"),
    readSub("factures"), readSub("encaissements"), readSub("journal")
  ]);
  state.cache = { ...state.cache, clients, stock, bons, factures, encaissements, journal };
}

async function addJournalEntry(cid, ref, libelle, lignes) {
  const d = lignes.reduce((s, l) => s + Number(l.debit || 0), 0);
  const c = lignes.reduce((s, l) => s + Number(l.credit || 0), 0);
  if (Math.round(d) !== Math.round(c)) throw new Error("Écriture non équilibrée.");
  await addDoc(collection(db, "entreprises", cid, "journal"), {
    date: new Date().toISOString().slice(0, 10),
    piece: ref, libelle, lignes, totalDebit: d, totalCredit: c, createdAt: serverTimestamp()
  });
}

function renderRoute() {
  const el = document.getElementById("content");
  const views = {
    super_admin: renderSuperAdmin,
    dashboard: renderDashboard,
    journal: renderJournal,
    clients: renderClients,
    stock: renderStock,
    bons: renderBons,
    factures: renderFactures,
    encaissements: renderEncaissements,
    rapports: renderRapports,
    utilisateurs: renderUtilisateurs,
    parametres: renderParametres
  };
  (views[state.route] || renderDashboard)(el);
}

function renderSuperAdmin(el) {
  const list = state.cache.entreprises;
  el.innerHTML = `
    <div class="card">
      <div class="card-title">Créer une entreprise</div>
      <form id="createCompanyForm" class="form-grid">
        <input name="nom" placeholder="Nom entreprise" required />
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
    <div class="card">
      <div class="card-title">Entreprises (${list.length})</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Entreprise</th><th>Pack</th><th>Statut</th><th>Action</th></tr></thead>
          <tbody>
            ${list.map((e) => `
              <tr>
                <td><strong>${e.nom}</strong></td>
                <td>${fmtFCFA(e.pack)}</td>
                <td><span class="badge ${e.statut === "actif" ? "badge-ok" : "badge-err"}">${e.statut}</span></td>
                <td><button class="btn btn-sm btn-outline" onclick="window.__toggleCompany('${e.id}','${e.statut}')">${e.statut === "actif" ? "Bloquer" : "Activer"}</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
  document.getElementById("createCompanyForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const compRef = await addDoc(collection(db, "entreprises"), {
      nom: f.get("nom").trim(),
      telephone: f.get("telephone").trim(),
      pack: Number(f.get("pack")),
      statut: "actif",
      tvaActive: true,
      createdAt: serverTimestamp()
    });
    const secApp = initializeApp(firebaseConfig, "sec-" + Date.now());
    const secAuth = getAuth(secApp);
    const cred = await createUserWithEmailAndPassword(secAuth, f.get("patronEmail").trim(), f.get("patronPass"));
    await setDoc(doc(db, "utilisateurs", cred.user.uid), {
      nom: f.get("patronNom").trim(),
      email: f.get("patronEmail").trim(),
      role: "patron",
      entrepriseId: compRef.id,
      actif: true,
      createdAt: serverTimestamp()
    });
    await signOut(secAuth);
    toast("Entreprise créée.");
    await loadData();
    renderSuperAdmin(el);
  });
}

window.__toggleCompany = async (id, statut) => {
  await updateDoc(doc(db, "entreprises", id), { statut: statut === "actif" ? "bloque" : "actif" });
  toast("Statut mis à jour.");
  await loadData();
  renderSuperAdmin(document.getElementById("content"));
};

function renderDashboard(el) {
  const ca = state.cache.factures.reduce((s, f) => s + Number(f.totalTTC || 0), 0);
  const enc = state.cache.encaissements.reduce((s, p) => s + Number(p.montant || 0), 0);
  const stockVal = state.cache.stock.reduce((s, p) => s + Number(p.qte || 0) * Number(p.prixAchat || 0), 0);
  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Ventes TTC</div><div class="kpi-value">${fmtFCFA(ca)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Encaissements</div><div class="kpi-value">${fmtFCFA(enc)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Créances</div><div class="kpi-value">${fmtFCFA(Math.max(0, ca - enc))}</div></div>
      <div class="kpi-card"><div class="kpi-label">Valeur stock</div><div class="kpi-value">${fmtFCFA(stockVal)}</div></div>
    </div>
  `;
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
    <div class="card"><div class="card-title">Nouveau client</div>
      <form id="clientForm" class="form-grid">
        <input name="nom" placeholder="Nom client" required />
        <input name="telephone" placeholder="Téléphone" required />
        <select name="tvaApplicable"><option value="true">TVA 18%</option><option value="false">Sans TVA</option></select>
        <button class="btn btn-primary" type="submit">Ajouter</button>
      </form>
    </div>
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
    toast("Client enregistré."); await loadData(); renderClients(el);
  });
}

function renderStock(el) {
  el.innerHTML = `
    <div class="card"><div class="card-title">Ajouter un article</div>
      <form id="stockForm" class="form-grid">
        <input name="nom" placeholder="Article" required />
        <input name="qte" type="number" min="0" placeholder="Quantité" required />
        <input name="seuil" type="number" min="0" value="5" placeholder="Seuil" required />
        <input name="prixAchat" type="number" min="0" placeholder="Achat FCFA" required />
        <input name="prixVente" type="number" min="0" placeholder="Vente HT FCFA" required />
        <button class="btn btn-primary" type="submit">Enregistrer</button>
      </form>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Article</th><th>Qté</th><th>Vente HT</th><th>État</th></tr></thead>
      <tbody>${state.cache.stock.map((p) => {
        const low = Number(p.qte || 0) <= Number(p.seuil || 5);
        return `<tr><td>${p.nom}</td><td>${p.qte}</td><td>${fmtFCFA(p.prixVente)}</td><td><span class="badge ${low ? "badge-warn" : "badge-ok"}">${low ? "Faible" : "OK"}</span></td></tr>`;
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
    toast("Article enregistré."); await loadData(); renderStock(el);
  });
}

function renderBons(el) {
  const { clients, stock, bons } = state.cache;
  el.innerHTML = `
    <div class="card"><div class="card-title">Bon d'enlèvement</div>
      <form id="bonForm" class="form-grid">
        <select name="clientId" required><option value="">Client...</option>${clients.map((c) => `<option value="${c.id}">${c.nom}</option>`).join("")}</select>
        <select name="articleId" required><option value="">Article...</option>${stock.map((p) => `<option value="${p.id}">${p.nom} (${p.qte})</option>`).join("")}</select>
        <input name="qte" type="number" min="1" value="1" required />
        <button class="btn btn-success" type="submit">Valider</button>
      </form>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Réf</th><th>Client</th><th>Article</th><th>Qté</th><th>Action</th></tr></thead>
      <tbody>${bons.map((b) => `<tr><td>${b.ref}</td><td>${b.clientNom}</td><td>${b.articleNom}</td><td>${b.qte}</td><td><button class="btn btn-sm btn-primary" onclick="window.__facturerBon('${b.id}')">Facturer</button></td></tr>`).join("")}</tbody>
    </table></div></div>
  `;
  document.getElementById("bonForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const client = clients.find((c) => c.id === f.get("clientId"));
    const qte = Number(f.get("qte"));
    const artRef = doc(db, "entreprises", state.company.id, "stock", f.get("articleId"));
    let bonData = null;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(artRef);
      if (!snap.exists() || Number(snap.data().qte) < qte) throw new Error("Stock insuffisant.");
      const art = snap.data();
      tx.update(artRef, { qte: Number(art.qte) - qte });
      bonData = {
        ref: "BL-" + Date.now().toString().slice(-6),
        clientId: client.id, clientNom: client.nom, clientTva: client.tvaApplicable !== false,
        articleId: artRef.id, articleNom: art.nom, qte,
        montantHT: qte * Number(art.prixVente || 0)
      };
    });
    await addDoc(collection(db, "entreprises", state.company.id, "bons_enlevement"), bonData);
    toast("Bon validé."); await loadData(); renderBons(el);
  });
}

window.__facturerBon = async (bonId) => {
  const bon = state.cache.bons.find((b) => b.id === bonId);
  if (!bon) return;
  const avecTVA = Boolean(state.company.tvaActive && bon.clientTva !== false);
  const ht = Number(bon.montantHT || 0);
  const tva = avecTVA ? Math.round(ht * TVA_RATE) : 0;
  const ttc = ht + tva;
  const ref = "FAC-" + Date.now().toString().slice(-6);
  await addDoc(collection(db, "entreprises", state.company.id, "factures"), {
    ref, clientId: bon.clientId, clientNom: bon.clientNom, montantHT: ht, montantTVA: tva, totalTTC: ttc, paye: 0
  });
  const lignes = avecTVA
    ? [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }, { compte: "443", debit: 0, credit: tva }]
    : [{ compte: "411", debit: ttc, credit: 0 }, { compte: "701", debit: 0, credit: ht }];
  await addJournalEntry(state.company.id, ref, `Facture ${ref}`, lignes);
  toast(`Facture ${ref} créée.`); await loadData(); state.route = "factures"; renderShellMeta(); renderRoute();
};

function renderFactures(el) {
  el.innerHTML = `<div class="card"><div class="table-wrap"><table>
    <thead><tr><th>Réf</th><th>Client</th><th>TTC</th><th>Payé</th><th>Actions</th></tr></thead>
    <tbody>${state.cache.factures.map((f) => {
      const msg = encodeURIComponent(`Facture ${f.ref} : ${fmtFCFA(f.totalTTC)}`);
      return `<tr><td>${f.ref}</td><td>${f.clientNom}</td><td>${fmtFCFA(f.totalTTC)}</td><td>${fmtFCFA(f.paye || 0)}</td><td><button class="btn btn-sm btn-outline" onclick="window.print()">PDF</button> <a class="btn btn-sm btn-success" target="_blank" href="https://wa.me/?text=${msg}">WhatsApp</a></td></tr>`;
    }).join("")}</tbody>
  </table></div></div>`;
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
    toast("Encaissement enregistré."); await loadData(); renderEncaissements(el);
  });
}

function renderRapports(el) {
  const ht = state.cache.factures.reduce((s, f) => s + Number(f.montantHT || 0), 0);
  const tva = state.cache.factures.reduce((s, f) => s + Number(f.montantTVA || 0), 0);
  el.innerHTML = `<div class="kpi-grid">
    <div class="kpi-card"><div class="kpi-label">Ventes HT</div><div class="kpi-value">${fmtFCFA(ht)}</div></div>
    <div class="kpi-card"><div class="kpi-label">TVA à reverser</div><div class="kpi-value">${fmtFCFA(tva)}</div></div>
  </div>`;
}

function renderUtilisateurs(el) {
  el.innerHTML = `<div class="card"><div class="card-title">Créer un utilisateur</div>
    <form id="userForm" class="form-grid">
      <input name="nom" placeholder="Nom" required />
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" minlength="6" placeholder="Mot de passe" required />
      <select name="role"><option value="comptable">Comptable</option><option value="magasinier">Magasinier</option><option value="caissier">Caissier</option></select>
      <button class="btn btn-primary" type="submit">Créer</button>
    </form></div>`;
  document.getElementById("userForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const secApp = initializeApp(firebaseConfig, "u-" + Date.now());
    const secAuth = getAuth(secApp);
    const cred = await createUserWithEmailAndPassword(secAuth, f.get("email").trim(), f.get("password"));
    await setDoc(doc(db, "utilisateurs", cred.user.uid), {
      nom: f.get("nom").trim(), email: f.get("email").trim(), role: f.get("role"),
      entrepriseId: state.company.id, actif: true
    });
    await signOut(secAuth);
    toast("Utilisateur créé."); e.target.reset();
  });
}

function renderParametres(el) {
  el.innerHTML = `<div class="card"><div class="card-title">${state.company.nom}</div>
    <form id="paramsForm" class="form-grid">
      <input name="nom" value="${state.company.nom || ""}" required />
      <input name="telephone" value="${state.company.telephone || ""}" required />
      <select name="tvaActive"><option value="true" ${state.company.tvaActive ? "selected" : ""}>TVA 18%</option><option value="false" ${!state.company.tvaActive ? "selected" : ""}>Sans TVA</option></select>
      <button class="btn btn-primary" type="submit">Enregistrer</button>
    </form>
    <p style="margin-top:10px;color:var(--muted);">Pack : ${PACK_PRICES[state.company.pack] || fmtFCFA(state.company.pack)}</p></div>`;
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
    toast("Enregistré.");
  });
}
