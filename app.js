import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,onAuthStateChanged,updatePassword,deleteUser} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getFirestore,collection,doc,setDoc,addDoc,getDoc,getDocs,updateDoc,deleteDoc,query,where,increment,serverTimestamp,runTransaction} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig={apiKey:"AIzaSyC2CUV3v8zMzx4YKjJqRk2na087vxuGA7Y",authDomain:"gestion-cc98a.firebaseapp.com",projectId:"gestion-cc98a",storageBucket:"gestion-cc98a.firebasestorage.app",messagingSenderId:"6026922386",appId:"1:6026922386:web:c675870520c2854921194b"};
const ADMIN="qdb9tzFnM6Xd78BLWfzC8o0jj9D2";
const fb=initializeApp(firebaseConfig),auth=getAuth(fb),db=getFirestore(fb);
const $=i=>document.getElementById(i),F=n=>Number(n||0).toLocaleString()+' F';
let profil=null,entreprise=null,vue='dashboard',D={},recherche='',wizard=null;
const col=n=>collection(db,"entreprises",profil.entrepriseId,n);
const ref=(n,id)=>doc(db,"entreprises",profil.entrepriseId,n,id);
const boutique=()=>entreprise.type=='boutique';
const peut=(...r)=>(boutique()&&profil.role=='patron')||r.includes(profil.role);
async function activite(t){await addDoc(col("activites"),{texte:t,par:profil.nom,role:profil.role,departement:profil.departement,createdAt:serverTimestamp()})}

function login(msg=""){$("app").innerHTML=`<div class="loginWrap">
<div class="loginTxt"><h1>Gestion</h1><p>Commercial, Magasin et Comptabilité connectés. Un bon validé, tout le reste se fait automatiquement.</p></div>
<div class="card"><div class="logo">Gestion</div><p>Connecte-toi à ton espace</p>
${msg?`<p style="background:#f8d7da;color:#842029;padding:10px;border-radius:10px">${msg}</p>`:''}
<input id="email" placeholder="Email"><input id="pass" type="password" placeholder="Mot de passe">
<button id="b">Se connecter</button><p style="font-size:12px;color:#888">Entreprise • Boutique • Départements</p></div></div>`;
$("b").onclick=async()=>{
 $("b").textContent="Connexion en cours...";
 try{await signInWithEmailAndPassword(auth,$("email").value.trim().toLowerCase(),$("pass").value)}
 catch(e){login("Connexion refusée : "+e.code)}
}}

async function creerCompte(email,pass){
 const a2=initializeApp(firebaseConfig,"c"+Date.now()),au2=getAuth(a2);
 try{
  const c=await createUserWithEmailAndPassword(au2,email,pass);
  await signOut(au2);return c.user.uid;
 }catch(e){
  if(e.code=='auth/email-already-in-use'){
   try{
    const c=await signInWithEmailAndPassword(au2,email,pass);
    const uid=c.user.uid;await signOut(au2);return uid;
   }catch(e2){
    throw new Error("Cet email existe déjà avec un autre mot de passe. Recrée avec l'ancien mot de passe, ou supprime l'utilisateur dans Firebase > Authentication.");
   }
  }
  throw e;
 }
}

async function supprimerEntreprise(id,nom){
 if(!confirm("Supprimer définitivement "+nom+" ?\nDonnées, utilisateurs, emails et mots de passe seront effacés."))return;
 if(prompt("Pour confirmer, écris SUPPRIMER")!=="SUPPRIMER")return alert("Suppression annulée");
 $("app").innerHTML='<div class="card" style="margin:80px auto">Suppression totale en cours...</div>';
 const u=await getDocs(query(collection(db,"utilisateurs"),where("entrepriseId","==",id)));
 for(const d of u.docs){
  const x=d.data();
  if(x.email&&x.mdp){
   try{
    const a2=initializeApp(firebaseConfig,"del"+Date.now()+Math.random()),au2=getAuth(a2);
    const c=await signInWithEmailAndPassword(au2,x.email,x.mdp);
    await deleteUser(c.user);
   }catch(e){console.log("Compte déjà absent :",x.email)}
  }
 }
 for(const n of["departements","clients","produits","commandes","factures","encaissements","journal","activites"]){
  const s=await getDocs(collection(db,"entreprises",id,n));
  for(const d of s.docs)await deleteDoc(d.ref);
 }
 for(const d of u.docs)await deleteDoc(d.ref);
 await deleteDoc(doc(db,"entreprises",id));
 alert(nom+" supprimée totalement : données, emails et mots de passe effacés.");
 superAdmin();
}

async function superAdmin(){
 const s=await getDocs(collection(db,"entreprises")),E=s.docs.map(d=>({id:d.id,...d.data()}));
 $("app").innerHTML=`<div class="layout"><aside class="side"><h2>Gestion</h2><p>Super Admin</p>
 <nav><button class="actif">🏠 Tableau de bord</button><button id="out">🚪 Déconnexion</button></nav></aside>
 <main class="main"><h1>Mes clients</h1>
 <div class="grid"><div class="box"><h2>${E.length}</h2>Total</div>
 <div class="box"><h2>${E.filter(e=>e.type=='entreprise').length}</h2>Entreprises</div>
 <div class="box"><h2>${E.filter(e=>e.type=='boutique').length}</h2>Boutiques</div>
 <div class="box"><h2>${F(E.filter(e=>e.statut=='active').reduce((a,e)=>a+Number(e.prix||0),0))}</h2>Revenu / mois</div></div>
 <div class="box"><h3>Que veux-tu créer ?</h3>
 <select id="type"><option value="entreprise">🏢 Entreprise : le chef crée ses départements</option>
 <option value="boutique">🏪 Boutique : le patron a tout sur son dashboard</option></select>
 <input id="nom" placeholder="Nom de l'entreprise / boutique">
 <input id="np" placeholder="Nom du chef / patron"><input id="ep" placeholder="Email du chef / patron">
 <input id="pp" placeholder="Mot de passe de départ, il pourra le modifier">
 <select id="prix"><option value="5000">5 000 F/mois</option><option value="15000">15 000 F/mois</option><option value="25000">25 000 F/mois</option></select>
 <button id="creer">Créer le compte du chef / patron</button></div>
 <table><tr><th>Nom</th><th>Type</th><th>Chef</th><th>Pack</th><th>Statut</th><th>Actions</th></tr>
 ${E.map(e=>`<tr><td>${e.nom}</td><td>${e.type||'entreprise'}</td><td>${e.emailPatron}</td><td>${F(e.prix)}</td><td>${e.statut}</td><td>
 ${e.statut=='active'?`<button class="gris" data-b="${e.id}">Bloquer</button>`:`<button class="vert" data-a="${e.id}">Réactiver</button>`}
 <button class="rouge" data-s="${e.id}" data-nom="${e.nom}">Supprimer tout</button></td></tr>`).join("")}</table></main></div>`;
 $("out").onclick=()=>signOut(auth);
 $("creer").onclick=async()=>{try{
  const email=$("ep").value.trim().toLowerCase();
  const uid=await creerCompte(email,$("pp").value);
  const r=await addDoc(collection(db,"entreprises"),{nom:$("nom").value,type:$("type").value,nomPatron:$("np").value,emailPatron:email,patronUid:uid,prix:Number($("prix").value),statut:"active",adresse:"",telephone:"",emailFacture:"",logo:"",mentions:"Merci de votre confiance",createdAt:serverTimestamp()});
  await setDoc(doc(db,"utilisateurs",uid),{nom:$("np").value,email:email,mdp:$("pp").value,role:"patron",departement:"Direction",entrepriseId:r.id,photo:"",couleur:"#0b2a5b"});
  alert("Créé. Il peut se connecter avec "+email);superAdmin()}catch(e){alert(e.message)}};
 document.querySelectorAll("[data-b]").forEach(x=>x.onclick=async()=>{await updateDoc(doc(db,"entreprises",x.dataset.b),{statut:"bloquee"});superAdmin()});
 document.querySelectorAll("[data-a]").forEach(x=>x.onclick=async()=>{await updateDoc(doc(db,"entreprises",x.dataset.a),{statut:"active"});superAdmin()});
 document.querySelectorAll("[data-s]").forEach(x=>x.onclick=()=>supprimerEntreprise(x.dataset.s,x.dataset.nom));
}

async function charger(){
 for(const n of["departements","clients","produits","commandes","factures","encaissements","journal","activites"]){
  const s=await getDocs(col(n));D[n]=s.docs.map(d=>({id:d.id,...d.data()}));
 }
 const s=await getDocs(query(collection(db,"utilisateurs"),where("entrepriseId","==",profil.entrepriseId)));
 D.employes=s.docs.map(d=>({id:d.id,...d.data()}));
}

function menu(){
 const attMag=D.commandes.filter(x=>x.statut=='en_attente_magasin').length;
 const attCompta=D.commandes.filter(x=>x.statut=='stock_valide').length;
 const impayees=D.factures.filter(f=>Number(f.reste)>0).length;
 const p=n=>n?`<span class="pastille">${n}</span>`:'';
 let m=[["dashboard","🏠 Tableau de bord"]];
 if(profil.role=='patron'&&!boutique())m.push(["departements","🏢 Départements"],["utilisateurs","👥 Responsables"]);
 if(peut('commercial'))m.push(["clients","🧑 Clients"]);
 if(peut('magasinier'))m.push(["stock","📦 Stock"]);
 m.push(["commandes","🧾 Commandes / Bons"+p(peut('magasinier')?attMag:peut('comptable')?attCompta:0)]);
 if(peut('comptable'))m.push(["factures","📄 Factures"+p(impayees)],["compta","📚 Comptabilité"]);
 if(profil.role=='patron')m.push(["rapports","📊 Rapports / Mouvements"]);
 m.push(["parametres","⚙️ Paramètres"]);
 return m.map(x=>`<button data-vue="${x[0]}" class="${vue==x[0]?'actif':''}">${x[1]}</button>`).join("");
}

function imprimer(titre,corps){
 const w=window.open("","_blank");
 w.document.write(`<html><head><title>${titre}</title><style>body{font-family:Arial;padding:40px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:10px}.tete{display:flex;justify-content:space-between}</style></head><body>
 <div class="tete"><div>${entreprise.logo?`<img src="${entreprise.logo}" style="height:70px">`:''}<h1>${entreprise.nom}</h1>
 <p>${entreprise.adresse||''}<br>${entreprise.telephone||''}<br>${entreprise.emailFacture||''}</p></div>
 <div><h2>${titre}</h2><p>${new Date().toLocaleDateString()}</p></div></div>${corps}
 <p>${entreprise.mentions||''}</p><script>print()<\/script></body></html>`);w.document.close();
}
function imprimerBon(x){imprimer("BON D'ENLÈVEMENT "+x.numero,
 `<p><b>Client :</b> ${x.clientNom}</p><table><tr><th>Produit</th><th>Quantité</th><th>Prix</th><th>Total</th></tr>
 <tr><td>${x.produitNom}</td><td>${x.quantite}</td><td>${F(x.prix)}</td><td>${F(x.montant)}</td></tr></table>
 <p>Commercial : ${x.commercial} • Magasin : ${x.magasinier||'en attente'} • Statut : ${x.statut}</p>`)}
function imprimerFacture(f){imprimer("FACTURE "+f.numero,
 `<p><b>Client :</b> ${f.clientNom}</p><table><tr><th>Désignation</th><th>Montant</th></tr>
 <tr><td>${f.produitNom||'Vente'} x${f.quantite||1}</td><td>${F(f.ht)} HT</td></tr>
 <tr><td>TVA 18%</td><td>${F(f.tva)}</td></tr><tr><td><b>Total TTC</b></td><td><b>${F(f.ttc)}</b></td></tr>
 <tr><td>Reste à payer</td><td>${F(f.reste)}</td></tr></table>`)}

async function ecran(){
 await charger();
 const ventes=D.factures.reduce((a,f)=>a+Number(f.ttc||0),0);
 const creances=D.clients.reduce((a,c)=>a+Number(c.solde||0),0);
 const stockVal=D.produits.reduce((a,p)=>a+Number(p.quantite||0)*Number(p.prix||0),0);
 const tva=D.factures.reduce((a,f)=>a+Number(f.tva||0),0);
 const bons=D.commandes.filter(x=>!recherche||(x.numero||'').toLowerCase().includes(recherche.toLowerCase())||x.clientNom.toLowerCase().includes(recherche.toLowerCase()));
 const factures=D.factures.filter(f=>!recherche||f.numero.toLowerCase().includes(recherche.toLowerCase())||f.clientNom.toLowerCase().includes(recherche.toLowerCase()));
 let c="";
 if(vue=='dashboard'){
  const max=Math.max(1,...D.factures.map(f=>Number(f.ttc||0)));
  const bonsClients=[...D.clients].sort((a,b)=>Number(b.totalAchats||0)-Number(a.totalAchats||0)).slice(0,5);
  c=`<h1>Bonjour ${profil.nom}</h1><p>${entreprise.nom} • ${boutique()?'Boutique : tout est sur ton dashboard':profil.departement+' • '+profil.role}</p>
  <div class="grid"><div class="box"><h2>${F(ventes)}</h2>Ventes</div><div class="box"><h2>${F(creances)}</h2>Clients doivent</div>
  <div class="box"><h2>${F(stockVal)}</h2>Valeur du stock</div><div class="box"><h2>${F(tva)}</h2>TVA à reverser</div></div>
  <div class="box"><h3>Évolution des ventes</h3>${D.factures.slice(-10).map(f=>`<p>${f.numero} <span class="barre" style="width:${Math.round(f.ttc/max*55)}%"></span> ${F(f.ttc)}</p>`).join("")||"Aucune vente"}</div>
  <div class="box"><h3>🏆 Bons clients</h3>${bonsClients.map(x=>`<p>${x.nom} : ${F(x.totalAchats)} d'achats, doit ${F(x.solde)}</p>`).join("")||"Aucun client"}</div>
  <div class="box"><h3>Mouvements ${profil.role=='patron'?'de chaque département':''}</h3>
  ${D.activites.slice().reverse().slice(0,20).map(a=>`<p>• ${a.texte} <span class="badge">${a.departement||a.role} - ${a.par}</span></p>`).join("")||"Aucun mouvement"}</div>`;
 }
 if(vue=='departements')c=`<h1>Mes départements</h1><div class="box">
  <input id="nomDep" placeholder="Commercial, Magasin, Comptabilité..."><button id="creerDep">Créer le département</button></div>
  <table><tr><th>Département</th><th>Responsables</th><th>Mouvements</th></tr>
  ${D.departements.map(d=>`<tr><td>${d.nom}</td><td>${D.employes.filter(e=>e.departement==d.nom).map(e=>e.nom).join(", ")}</td>
  <td>${D.activites.filter(a=>a.departement==d.nom).length}</td></tr>`).join("")}</table>`;
 if(vue=='utilisateurs')c=`<h1>Responsables des départements</h1><div class="box">
  <input id="nomEmp" placeholder="Nom"><input id="emailEmp" placeholder="Email">
  <input id="passEmp" placeholder="Mot de passe de départ, modifiable par lui">
  <select id="roleEmp"><option value="commercial">Commercial</option><option value="magasinier">Magasinier</option><option value="comptable">Comptable</option></select>
  <select id="depEmp">${D.departements.map(d=>`<option>${d.nom}</option>`).join("")}</select>
  <button id="creerEmp">Créer le responsable</button></div>
  <table><tr><th>Nom</th><th>Rôle</th><th>Département</th></tr>
  ${D.employes.map(e=>`<tr><td>${e.nom}</td><td>${e.role}</td><td>${e.departement}</td></tr>`).join("")}</table>`;
 if(vue=='clients')c=`<h1>Mes clients</h1><div class="box">
  <input id="nomClient" placeholder="Nom du client"><input id="telClient" placeholder="Téléphone">
  <label><input type="checkbox" id="tvaClient" style="width:auto"> Client avec TVA 18%</label>
  <button id="creerClient">Créer le client</button></div>
  <table><tr><th>Client</th><th>Téléphone</th><th>TVA</th><th>Achats</th><th>Il doit</th></tr>
  ${D.clients.map(x=>`<tr><td>${x.nom}</td><td>${x.telephone||''}</td><td>${x.tva?'Oui':'Non'}</td><td>${F(x.totalAchats)}</td><td><b>${F(x.solde)}</b></td></tr>`).join("")}</table>`;
 if(vue=='stock')c=`<h1>Stock</h1><div class="box"><button id="nouveauStock" class="vert">🆕 Nouvel stock / Entrée stock de départ</button><div id="wiz"></div></div>
  <div class="box"><h3>Ajouter un produit</h3><input id="nomProd" placeholder="Produit">
  <input id="qteProd" type="number" placeholder="Quantité"><input id="prixProd" type="number" placeholder="Prix FCFA">
  <button id="creerProd">Ajouter</button></div>
  <table><tr><th>Produit</th><th>Quantité</th><th>Prix</th><th>Actions</th></tr>
  ${D.produits.map(p=>`<tr><td>${p.nom}</td><td>${p.quantite} ${p.quantite<=5?'<span class="badge">faible</span>':''}</td><td>${F(p.prix)}</td>
  <td><button class="gris" data-mod="${p.id}">Modifier</button><button class="rouge" data-del="${p.id}">Supprimer</button></td></tr>`).join("")}</table>`;
 if(vue=='commandes'){
  c=`<h1>Commandes / Bons d'enlèvement</h1><div class="box">
  <input id="rech" placeholder="🔎 Rechercher un bon par son numéro ou client" value="${recherche}">
  <button id="btnRech">Rechercher</button></div>`;
  if(peut('commercial'))c+=`<div class="box"><h3>Nouvelle commande</h3>
   <select id="cmdClient">${D.clients.map(x=>`<option value="${x.id}">${x.nom}</option>`).join("")}</select>
   <select id="cmdProd">${D.produits.map(p=>`<option value="${p.id}">${p.nom} - ${F(p.prix)} (stock ${p.quantite})</option>`).join("")}</select>
   <input id="cmdQte" type="number" value="1"><button id="creerCmd">Valider et générer le bon d'enlèvement</button></div>`;
  c+=`<table><tr><th>N° Bon</th><th>Client</th><th>Produit</th><th>Qté</th><th>Montant</th><th>Statut</th><th>Actions</th></tr>
  ${bons.map(x=>`<tr><td>${x.numero||''}</td><td>${x.clientNom}</td><td>${x.produitNom}</td><td>${x.quantite}</td><td>${F(x.montant)}</td>
  <td><span class="badge">${x.statut}</span></td><td><button class="gris" data-bon="${x.id}">🖨️ Bon</button>
  ${x.statut=='en_attente_magasin'&&peut('magasinier')?`<button class="vert" data-stock="${x.id}">Valider la sortie</button>`:''}
  ${x.statut=='stock_valide'&&peut('comptable')?`<button data-facture="${x.id}">Générer la facture</button>`:''}
  </td></tr>`).join("")}</table>`;
 }
 if(vue=='factures')c=`<h1>Factures</h1><div class="box">
  <input id="rech" placeholder="🔎 Rechercher une facture par son numéro" value="${recherche}">
  <button id="btnRech">Rechercher</button></div>
  <table><tr><th>N°</th><th>Client</th><th>HT</th><th>TVA</th><th>TTC</th><th>Reste</th><th>Actions</th></tr>
  ${factures.map(f=>`<tr><td>${f.numero}</td><td>${f.clientNom}</td><td>${F(f.ht)}</td><td>${F(f.tva)}</td><td>${F(f.ttc)}</td><td><b>${F(f.reste)}</b></td>
  <td><button class="gris" data-print="${f.id}">🖨️ Refaire / Imprimer</button>
  ${Number(f.reste)>0?`<button class="vert" data-regler="${f.id}">💰 Régler</button>`:'<span class="badge">Payée</span>'}</td></tr>`).join("")}</table>`;
 if(vue=='compta')c=`<h1>Comptabilité automatique</h1>
  <div class="grid"><div class="box"><h2>${F(ventes)}</h2>Ventes</div><div class="box"><h2>${F(tva)}</h2>TVA 443</div>
  <div class="box"><h2>${F(creances)}</h2>Clients 411</div>
  <div class="box"><h2>${F(D.encaissements.reduce((a,e)=>a+Number(e.montant||0),0))}</h2>Encaissé 571/521</div></div>
  <table><tr><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr>
  ${D.journal.map(j=>`<tr><td>${j.compte}</td><td>${j.libelle}</td><td>${j.debit?F(j.debit):''}</td><td>${j.credit?F(j.credit):''}</td></tr>`).join("")}</table>`;
 if(vue=='rapports')c=`<h1>Rapports et mouvements</h1><div class="grid">
  <div class="box"><h2>${F(ventes)}</h2>Ventes</div><div class="box"><h2>${F(creances)}</h2>Créances</div>
  <div class="box"><h2>${D.commandes.length}</h2>Bons</div><div class="box"><h2>${D.factures.length}</h2>Factures</div></div>
  <div class="box">${D.activites.slice().reverse().map(a=>`<p>• ${a.texte} <span class="badge">${a.departement||a.role}</span></p>`).join("")}</div>`;
 if(vue=='parametres')c=`<h1>Mes paramètres</h1><div class="box"><h3>Mon profil et mon interface</h3>
  <input id="pNom" value="${profil.nom}" placeholder="Mon nom">
  <input id="pPhoto" value="${profil.photo||''}" placeholder="Lien de ma photo">
  <label>Couleur de mon dashboard</label><input id="pCouleur" type="color" value="${profil.couleur||'#0b2a5b'}">
  <input id="pPass" type="password" placeholder="Nouveau mot de passe, laisser vide si inchangé">
  <button id="saveProfil">Enregistrer mon profil</button></div>
  ${profil.role=='patron'?`<div class="box"><h3>Personnaliser mes factures et bons</h3>
  <input id="fAdresse" value="${entreprise.adresse||''}" placeholder="Adresse">
  <input id="fTel" value="${entreprise.telephone||''}" placeholder="Téléphone">
  <input id="fEmail" value="${entreprise.emailFacture||''}" placeholder="Email sur la facture">
  <input id="fLogo" value="${entreprise.logo||''}" placeholder="Lien du logo">
  <input id="fMentions" value="${entreprise.mentions||''}" placeholder="Mentions en bas de facture">
  <button id="saveFacture">Enregistrer la personnalisation</button></div>`:''}`;
 $("app").innerHTML=`<div class="layout"><aside class="side" style="background:${profil.couleur||'#0b2a5b'}">
 ${profil.photo?`<img src="${profil.photo}">`:''}<h2>Gestion</h2>
 <p>${entreprise.nom} (${entreprise.type||'entreprise'})<br>${profil.nom} • ${profil.role}</p>
 <nav>${menu()}<button id="refresh">🔄 Actualiser</button><button id="out">🚪 Déconnexion</button></nav></aside>
 <main class="main">${c}</main></div>`;
 $("out").onclick=()=>signOut(auth);
 $("refresh").onclick=()=>ecran();
 document.querySelectorAll("[data-vue]").forEach(b=>b.onclick=()=>{vue=b.dataset.vue;recherche='';ecran()});
 brancher();
}

function brancher(){
 if($("btnRech"))$("btnRech").onclick=()=>{recherche=$("rech").value;ecran()};
 if($("rech"))$("rech").onkeydown=e=>{if(e.key=='Enter'){recherche=e.target.value;ecran()}};
 if($("creerDep"))$("creerDep").onclick=async()=>{
  if(!$("nomDep").value.trim())return alert("Nom du département obligatoire");
  if(D.departements.some(d=>d.nom.toLowerCase()==$("nomDep").value.trim().toLowerCase()))return alert("Ce département existe déjà");
  await addDoc(col("departements"),{nom:$("nomDep").value.trim(),createdAt:serverTimestamp()});
  await activite("Département créé : "+$("nomDep").value);ecran()};
 if($("creerEmp"))$("creerEmp").onclick=async()=>{try{
  if(!D.departements.length)return alert("Crée d'abord un département");
  const email=$("emailEmp").value.trim().toLowerCase();
  const uid=await creerCompte(email,$("passEmp").value);
  await setDoc(doc(db,"utilisateurs",uid),{nom:$("nomEmp").value,email:email,mdp:$("passEmp").value,role:$("roleEmp").value,departement:$("depEmp").value,entrepriseId:profil.entrepriseId,photo:"",couleur:"#0b2a5b"});
  await activite("Responsable créé : "+$("nomEmp").value);alert("Créé, il pourra modifier ses paramètres");ecran()}catch(e){alert(e.message)}};
 if($("creerClient"))$("creerClient").onclick=async()=>{
  if(!$("nomClient").value.trim())return alert("Nom du client obligatoire");
  await addDoc(col("clients"),{nom:$("nomClient").value,telephone:$("telClient").value,tva:$("tvaClient").checked,solde:0,totalAchats:0,createdAt:serverTimestamp()});
  await activite("Client créé : "+$("nomClient").value);ecran()};
 if($("creerProd"))$("creerProd").onclick=async()=>{
  if(!$("nomProd").value.trim()||Number($("prixProd").value)<1)return alert("Produit et prix obligatoires");
  await addDoc(col("produits"),{nom:$("nomProd").value,quantite:Number($("qteProd").value||0),prix:Number($("prixProd").value),createdAt:serverTimestamp()});
  await activite("Produit ajouté : "+$("nomProd").value);ecran()};
 document.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(confirm("Supprimer ce produit ?")){await deleteDoc(ref("produits",b.dataset.del));ecran()}});
 document.querySelectorAll("[data-mod]").forEach(b=>b.onclick=async()=>{
  const p=D.produits.find(x=>x.id==b.dataset.mod);
  const nom=prompt("Nom",p.nom),q=prompt("Quantité",p.quantite),pr=prompt("Prix",p.prix);
  if(nom)await updateDoc(ref("produits",p.id),{nom,quantite:Number(q),prix:Number(pr)});ecran()});
 if($("nouveauStock"))$("nouveauStock").onclick=()=>{
  $("wiz").innerHTML=`<h3>Étape 1 : combien de produits vends-tu ?</h3>
  <input id="nbProd" type="number" placeholder="Ex : 5"><button id="wiz1">Suivant</button>`;
  $("wiz1").onclick=()=>{
   const n=Number($("nbProd").value);if(n<1)return alert("Entre un nombre");
   $("wiz").innerHTML=`<h3>Étape 2 : écris tous tes produits</h3>`+
   Array.from({length:n},(_,i)=>`<input class="wizNom" placeholder="Produit ${i+1}">`).join("")+`<button id="wiz2">Suivant</button>`;
   $("wiz2").onclick=()=>{
    const noms=[...document.querySelectorAll(".wizNom")].map(x=>x.value.trim()).filter(Boolean);
    if(!noms.length)return alert("Écris au moins un produit");
    $("wiz").innerHTML=`<h3>Étape 3 : quantité de départ et prix</h3>`+
    noms.map(nom=>`<p><b>${nom}</b></p><input class="wizQte" type="number" placeholder="Quantité disponible">
    <input class="wizPrix" type="number" placeholder="Prix de vente FCFA">`).join("")+`<button id="wiz3">Voir l'aperçu</button>`;
    $("wiz3").onclick=()=>{
     const q=[...document.querySelectorAll(".wizQte")],p=[...document.querySelectorAll(".wizPrix")];
     wizard=noms.map((nom,i)=>({nom,quantite:Number(q[i].value||0),prix:Number(p[i].value||0)}));
     if(wizard.some(x=>x.prix<1))return alert("Chaque produit doit avoir un prix");
     $("wiz").innerHTML=`<h3>Aperçu de ton stock de départ</h3>
     <table><tr><th>Produit</th><th>Quantité</th><th>Prix</th></tr>
     ${wizard.map(x=>`<tr><td>${x.nom}</td><td>${x.quantite}</td><td>${F(x.prix)}</td></tr>`).join("")}</table>
     <button id="wizSave" class="vert">✅ C'est bon, Enregistrer</button>`;
     $("wizSave").onclick=async()=>{
      for(const x of wizard)await addDoc(col("produits"),{...x,createdAt:serverTimestamp()});
      await activite("Stock de départ enregistré : "+wizard.length+" produits");
      alert("Stock enregistré");ecran()};
    };
   };
  };
 };
 if($("creerCmd"))$("creerCmd").onclick=async()=>{
  const cl=D.clients.find(x=>x.id==$("cmdClient").value),pr=D.produits.find(x=>x.id==$("cmdProd").value),q=Number($("cmdQte").value);
  if(!cl||!pr||q<1)return alert("Client, produit, quantité obligatoires");
  if(q>pr.quantite)return alert("Stock insuffisant : il reste "+pr.quantite+" "+pr.nom);
  const numero="BON-"+Date.now().toString().slice(-6);
  const r=await addDoc(col("commandes"),{numero,clientId:cl.id,clientNom:cl.nom,produitId:pr.id,produitNom:pr.nom,quantite:q,prix:pr.prix,montant:q*pr.prix,statut:"en_attente_magasin",commercial:profil.nom,createdAt:serverTimestamp()});
  await activite("Bon "+numero+" créé pour "+cl.nom+" "+F(q*pr.prix));
  imprimerBon({id:r.id,numero,clientNom:cl.nom,produitNom:pr.nom,quantite:q,prix:pr.prix,montant:q*pr.prix,commercial:profil.nom,statut:"en_attente_magasin"});
  alert("Bon "+numero+" envoyé au Magasin");ecran()};
 document.querySelectorAll("[data-bon]").forEach(b=>b.onclick=()=>imprimerBon(D.commandes.find(x=>x.id==b.dataset.bon)));
 document.querySelectorAll("[data-stock]").forEach(b=>b.onclick=async()=>{try{
  const x=D.commandes.find(o=>o.id==b.dataset.stock);
  await runTransaction(db,async t=>{
   const cmd=await t.get(ref("commandes",x.id)),pr=await t.get(ref("produits",x.produitId));
   if(cmd.data().statut!='en_attente_magasin')throw "Ce bon a déjà été traité";
   if(!pr.exists()||pr.data().quantite<x.quantite)throw "Stock insuffisant";
   t.update(ref("produits",x.produitId),{quantite:pr.data().quantite-x.quantite});
   t.update(ref("commandes",x.id),{statut:"stock_valide",magasinier:profil.nom});
  });
  await activite("Magasin a validé "+x.numero+", envoyé au Comptable");
  alert("Validé, le Comptable reçoit le bon");ecran()}catch(e){alert(e)}});
 document.querySelectorAll("[data-facture]").forEach(b=>b.onclick=async()=>{try{
  const x=D.commandes.find(o=>o.id==b.dataset.facture);
  if(D.factures.some(f=>f.commandeId==x.id))return alert("Ce bon est déjà facturé");
  const cl=D.clients.find(c=>c.id==x.clientId);
  const avecTva=!!(cl&&cl.tva),ht=avecTva?Math.round(x.montant/1.18):x.montant,tva=avecTva?x.montant-ht:0,ttc=x.montant;
  const numero="FAC-"+Date.now().toString().slice(-6);
  const f={numero,bonNumero:x.numero,commandeId:x.id,clientId:x.clientId,clientNom:x.clientNom,produitNom:x.produitNom,quantite:x.quantite,ht,tva,ttc,reste:ttc,avecTva,createdAt:serverTimestamp()};
  await runTransaction(db,async t=>{
   const cmd=await t.get(ref("commandes",x.id));
   if(cmd.data().statut!='stock_valide')throw "Ce bon n'est pas prêt à facturer";
   t.update(ref("commandes",x.id),{statut:"facturee"});
  });
  await addDoc(col("factures"),f);
  await updateDoc(ref("clients",x.clientId),{solde:increment(ttc),totalAchats:increment(ttc)});
  await addDoc(col("journal"),{compte:"411",libelle:"Facture "+numero+" "+x.clientNom,debit:ttc,credit:0,createdAt:serverTimestamp()});
  await addDoc(col("journal"),{compte:"701",libelle:"Vente "+numero,debit:0,credit:ht,createdAt:serverTimestamp()});
  if(tva)await addDoc(col("journal"),{compte:"443",libelle:"TVA 18% "+numero,debit:0,credit:tva,createdAt:serverTimestamp()});
  await activite("Facture "+numero+" générée "+F(ttc));
  imprimerFacture(f);alert("Facture générée, compta automatique faite");ecran()}catch(e){alert(e)}});
 document.querySelectorAll("[data-print]").forEach(b=>b.onclick=()=>imprimerFacture(D.factures.find(f=>f.id==b.dataset.print)));
 document.querySelectorAll("[data-regler]").forEach(b=>b.onclick=async()=>{
  const f=D.factures.find(x=>x.id==b.dataset.regler);
  const m=Number(prompt("Montant réglé pour "+f.numero+" (reste "+F(f.reste)+")",f.reste));
  if(!m||m<1)return;
  if(m>Number(f.reste))return alert("Impossible : le règlement dépasse le reste de "+F(f.reste));
  const moyen=prompt("Moyen : Espèces, Flooz, T-Money, Virement","Espèces")||"Espèces";
  await addDoc(col("encaissements"),{facture:f.numero,clientId:f.clientId,clientNom:f.clientNom,montant:m,moyen,createdAt:serverTimestamp()});
  await updateDoc(ref("factures",f.id),{reste:increment(-m)});
  await updateDoc(ref("clients",f.clientId),{solde:increment(-m)});
  await addDoc(col("journal"),{compte:moyen=='Espèces'?'571':'521',libelle:"Règlement "+f.numero+" "+moyen,debit:m,credit:0,createdAt:serverTimestamp()});
  await addDoc(col("journal"),{compte:"411",libelle:"Paiement client "+f.clientNom,debit:0,credit:m,createdAt:serverTimestamp()});
  await activite("Facture "+f.numero+" réglée "+F(m));
  alert("Règlement enregistré, compta automatique faite");ecran()});
 if($("saveProfil"))$("saveProfil").onclick=async()=>{try{
  profil.nom=$("pNom").value;profil.photo=$("pPhoto").value;profil.couleur=$("pCouleur").value;
  await updateDoc(doc(db,"utilisateurs",auth.currentUser.uid),{nom:profil.nom,photo:profil.photo,couleur:profil.couleur});
  if($("pPass").value){
   await updatePassword(auth.currentUser,$("pPass").value);
   await updateDoc(doc(db,"utilisateurs",auth.currentUser.uid),{mdp:$("pPass").value});
  }
  alert("Paramètres enregistrés");ecran()}catch(e){alert(e.message)}};
 if($("saveFacture"))$("saveFacture").onclick=async()=>{
  const d={adresse:$("fAdresse").value,telephone:$("fTel").value,emailFacture:$("fEmail").value,logo:$("fLogo").value,mentions:$("fMentions").value};
  await updateDoc(doc(db,"entreprises",entreprise.id),d);Object.assign(entreprise,d);
  alert("Facture personnalisée enregistrée");ecran()};
}

onAuthStateChanged(auth,async user=>{
 if(!user)return login();
 if(user.uid===ADMIN)return superAdmin();
 try{
  const p=await getDoc(doc(db,"utilisateurs",user.uid));
  if(!p.exists()){
   await signOut(auth);
   return login("Ton email existe, mais aucun profil n'est rattaché. L'entreprise a été supprimée ou la création n'est pas allée au bout. Recrée l'entreprise depuis le compte Admin.");
  }
  profil=p.data();
  const e=await getDoc(doc(db,"entreprises",profil.entrepriseId));
  if(!e.exists()){
   await signOut(auth);
   return login("Ton profil existe, mais ton entreprise a été supprimée de la base.");
  }
  if(e.data().statut!='active'){
   await signOut(auth);
   return login("Ton entreprise est bloquée. Contacte l'administrateur.");
  }
  entreprise={id:e.id,...e.data()};vue='dashboard';ecran();
 }catch(err){
  await signOut(auth);
  login("Erreur de lecture dans la base : "+err.code+" - vérifie les Règles Firestore.");
 }
});
