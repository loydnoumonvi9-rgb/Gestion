import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getFirestore,collection,doc,setDoc,addDoc,getDoc,getDocs,updateDoc,deleteDoc,query,where,increment,serverTimestamp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig={apiKey:"AIzaSyC2CUV3v8zMzx4YKjJqRk2na087vxuGA7Y",authDomain:"gestion-cc98a.firebaseapp.com",projectId:"gestion-cc98a",storageBucket:"gestion-cc98a.firebasestorage.app",messagingSenderId:"6026922386",appId:"1:6026922386:web:c675870520c2854921194b"};
const ADMIN="qdb9tzFnM6Xd78BLWfzC8o0jj9D2";
const fb=initializeApp(firebaseConfig),auth=getAuth(fb),db=getFirestore(fb);
const $=i=>document.getElementById(i),F=n=>Number(n||0).toLocaleString()+' F';
let profil=null,entreprise=null,vue='dashboard',D={};
const col=n=>collection(db,"entreprises",profil.entrepriseId,n);
const ref=(n,id)=>doc(db,"entreprises",profil.entrepriseId,n,id);
const peut=(...r)=>profil.role=='patron'||r.includes(profil.role);
async function activite(txt){await addDoc(col("activites"),{texte:txt,par:profil.nom,role:profil.role,createdAt:serverTimestamp()})}

function login(){$("app").innerHTML=`<div class="card"><h1 style="color:#0b5ed7">Gestion</h1>
<p>Commercial • Magasin • Comptabilité</p>
<input id="email" placeholder="Email"><input id="pass" type="password" placeholder="Mot de passe">
<button id="b">Se connecter</button></div>`;
$("b").onclick=async()=>{try{await signInWithEmailAndPassword(auth,$("email").value.trim(),$("pass").value)}catch(e){alert(e.message)}}}

async function creerCompte(email,pass){
 const a2=initializeApp(firebaseConfig,"c"+Date.now()),au2=getAuth(a2);
 const c=await createUserWithEmailAndPassword(au2,email,pass);await signOut(au2);return c.user.uid;
}

/* TOI : SUPER ADMIN, TU CRÉES LES ENTREPRISES */
async function superAdmin(){
 const s=await getDocs(collection(db,"entreprises")),E=s.docs.map(d=>({id:d.id,...d.data()}));
 $("app").innerHTML=`<div class="layout"><aside class="side"><h2>Gestion</h2><p>Super Admin</p>
 <nav><button class="actif">🏠 Tableau de bord</button><button id="out">🚪 Déconnexion</button></nav></aside>
 <main class="main"><h1>Mes entreprises clientes</h1>
 <div class="grid"><div class="box"><h2>${E.length}</h2>Entreprises</div>
 <div class="box"><h2>${E.filter(e=>e.statut=='active').length}</h2>Actives</div>
 <div class="box"><h2>${F(E.filter(e=>e.statut=='active').reduce((a,e)=>a+Number(e.prix||0),0))}</h2>Revenu / mois</div></div>
 <div class="box"><h3>Créer une entreprise / boutique</h3>
 <input id="nom" placeholder="Nom entreprise"><input id="np" placeholder="Nom du chef / patron">
 <input id="ep" placeholder="Email du chef"><input id="pp" placeholder="Mot de passe du chef">
 <select id="prix"><option value="5000">Boutique 5 000 F/mois</option><option value="15000">PME 15 000 F/mois</option><option value="25000">Pro 25 000 F/mois</option></select>
 <button id="creer">Créer l'entreprise</button></div>
 <table><tr><th>Entreprise</th><th>Chef</th><th>Pack</th><th>Statut</th><th>Actions</th></tr>
 ${E.map(e=>`<tr><td>${e.nom}</td><td>${e.emailPatron}</td><td>${F(e.prix)}</td><td>${e.statut}</td><td>
 ${e.statut=='active'?`<button class="gris" data-b="${e.id}">Bloquer</button>`:`<button class="vert" data-a="${e.id}">Réactiver</button>`}
 <button class="rouge" data-s="${e.id}">Supprimer</button></td></tr>`).join("")}</table></main></div>`;
 $("out").onclick=()=>signOut(auth);
 $("creer").onclick=async()=>{try{
  const uid=await creerCompte($("ep").value.trim(),$("pp").value);
  const r=await addDoc(collection(db,"entreprises"),{nom:$("nom").value,nomPatron:$("np").value,emailPatron:$("ep").value.trim(),patronUid:uid,prix:Number($("prix").value),statut:"active",createdAt:serverTimestamp()});
  await setDoc(doc(db,"utilisateurs",uid),{nom:$("np").value,email:$("ep").value.trim(),role:"patron",departement:"Direction",entrepriseId:r.id});
  alert("Entreprise créée. Le chef peut se connecter et créer ses départements.");superAdmin()}catch(e){alert(e.message)}};
 document.querySelectorAll("[data-b]").forEach(x=>x.onclick=async()=>{await updateDoc(doc(db,"entreprises",x.dataset.b),{statut:"bloquee"});superAdmin()});
 document.querySelectorAll("[data-a]").forEach(x=>x.onclick=async()=>{await updateDoc(doc(db,"entreprises",x.dataset.a),{statut:"active"});superAdmin()});
 document.querySelectorAll("[data-s]").forEach(x=>x.onclick=async()=>{if(confirm("Supprimer définitivement ?")){await deleteDoc(doc(db,"entreprises",x.dataset.s));superAdmin()}});
}

async function charger(){
 for(const n of["departements","clients","produits","commandes","factures","encaissements","journal","activites"]){
  const s=await getDocs(col(n));D[n]=s.docs.map(d=>({id:d.id,...d.data()}));
 }
 const s=await getDocs(query(collection(db,"utilisateurs"),where("entrepriseId","==",profil.entrepriseId)));
 D.employes=s.docs.map(d=>({id:d.id,...d.data()}));
}

function menu(){
 let m=[["dashboard","🏠 Tableau de bord"]];
 if(profil.role=='patron')m.push(["departements","🏢 Départements"],["utilisateurs","👥 Utilisateurs"]);
 if(peut('commercial','comptable'))m.push(["clients","🧑 Clients"]);
 if(peut('magasinier'))m.push(["stock","📦 Stock"]);
 m.push(["commandes","🧾 Commandes"]);
 if(peut('comptable','caissier'))m.push(["factures","📄 Factures"],["encaissements","💰 Encaissements"]);
 if(peut('comptable'))m.push(["compta","📚 Comptabilité"]);
 if(profil.role=='patron')m.push(["rapports","📊 Rapports"]);
 return m.map(x=>`<button data-vue="${x[0]}" class="${vue==x[0]?'actif':''}">${x[1]}</button>`).join("");
}

async function ecran(){
 await charger();
 const ventes=D.factures.reduce((a,f)=>a+Number(f.ttc||0),0);
 const creances=D.clients.reduce((a,c)=>a+Number(c.solde||0),0);
 const stockVal=D.produits.reduce((a,p)=>a+Number(p.quantite||0)*Number(p.prix||0),0);
 const tva=D.factures.reduce((a,f)=>a+Number(f.tva||0),0);
 let c="";

 if(vue=='dashboard'){
  const max=Math.max(1,...D.factures.map(f=>Number(f.ttc||0)));
  c=`<h1>Bonjour ${profil.nom}</h1><p>${entreprise.nom} • ${profil.departement} • ${profil.role}</p>
  <div class="grid"><div class="box"><h2>${F(ventes)}</h2>Ventes facturées</div>
  <div class="box"><h2>${F(creances)}</h2>Les clients doivent</div>
  <div class="box"><h2>${F(stockVal)}</h2>Valeur du stock</div>
  <div class="box"><h2>${F(tva)}</h2>TVA à reverser</div></div>
  <div class="box"><h3>Graphique des ventes</h3>
  ${D.factures.slice(-7).map(f=>`<p>${f.numero} <span style="display:inline-block;height:16px;background:#0b5ed7;width:${Math.round(f.ttc/max*60)}%"></span> ${F(f.ttc)}</p>`).join("")||"Aucune vente pour le moment"}</div>
  <div class="box"><h3>Activités récentes ${profil.role=='patron'?'de tous les départements':''}</h3>
  ${D.activites.slice().reverse().slice(0,15).map(a=>`<p>• ${a.texte} <span class="badge">${a.par} - ${a.role}</span></p>`).join("")||"Aucune activité"}</div>`;
 }

 if(vue=='departements')c=`<h1>Départements</h1><div class="box">
  <input id="nomDep" placeholder="Ex : Commercial, Magasin, Comptabilité, Caisse">
  <button id="creerDep">Créer le département</button></div>
  <table><tr><th>Département</th><th>Utilisateurs</th></tr>
  ${D.departements.map(d=>`<tr><td>${d.nom}</td><td>${D.employes.filter(e=>e.departement==d.nom).length}</td></tr>`).join("")}</table>`;

 if(vue=='utilisateurs')c=`<h1>Utilisateurs</h1><div class="box">
  <input id="nomEmp" placeholder="Nom"><input id="emailEmp" placeholder="Email">
  <input id="passEmp" placeholder="Mot de passe temporaire">
  <select id="roleEmp"><option value="commercial">Commercial</option><option value="magasinier">Magasinier</option>
  <option value="comptable">Comptable</option><option value="caissier">Caissier</option></select>
  <select id="depEmp">${D.departements.map(d=>`<option>${d.nom}</option>`).join("")}</select>
  <button id="creerEmp">Créer l'utilisateur</button></div>
  <table><tr><th>Nom</th><th>Email</th><th>Rôle</th><th>Département</th></tr>
  ${D.employes.map(e=>`<tr><td>${e.nom}</td><td>${e.email}</td><td>${e.role}</td><td>${e.departement}</td></tr>`).join("")}</table>`;

 if(vue=='clients')c=`<h1>Clients et leurs comptes</h1><div class="box">
  <input id="nomClient" placeholder="Nom du client"><input id="telClient" placeholder="Téléphone">
  <label><input type="checkbox" id="tvaClient" style="width:auto"> Client avec TVA 18%</label>
  <button id="creerClient">Ajouter le client</button></div>
  <table><tr><th>Client</th><th>Téléphone</th><th>TVA</th><th>Il doit</th></tr>
  ${D.clients.map(x=>`<tr><td>${x.nom}</td><td>${x.telephone||''}</td><td>${x.tva?'Oui':'Non'}</td><td><b>${F(x.solde)}</b></td></tr>`).join("")}</table>`;

 if(vue=='stock')c=`<h1>Stock</h1><div class="box">
  <input id="nomProd" placeholder="Produit"><input id="qteProd" type="number" placeholder="Quantité">
  <input id="prixProd" type="number" placeholder="Prix de vente FCFA">
  <button id="creerProd">Entrée en stock</button></div>
  <table><tr><th>Produit</th><th>Quantité</th><th>Prix</th><th>Alerte</th></tr>
  ${D.produits.map(p=>`<tr><td>${p.nom}</td><td>${p.quantite}</td><td>${F(p.prix)}</td><td>${p.quantite<=5?'<span class="badge">Stock faible</span>':''}</td></tr>`).join("")}</table>`;

 if(vue=='commandes'){
  c=`<h1>Commandes / Bons d'enlèvement</h1>`;
  if(peut('commercial'))c+=`<div class="box"><h3>Nouvelle commande</h3>
   <select id="cmdClient">${D.clients.map(x=>`<option value="${x.id}">${x.nom}</option>`).join("")}</select>
   <select id="cmdProd">${D.produits.map(p=>`<option value="${p.id}">${p.nom} - ${F(p.prix)} (stock ${p.quantite})</option>`).join("")}</select>
   <input id="cmdQte" type="number" value="1"><button id="creerCmd">Valider la commande</button>
   <p>Elle part chez le Magasinier et le Comptable.</p></div>`;
  c+=`<table><tr><th>Client</th><th>Produit</th><th>Qté</th><th>Montant</th><th>Statut</th><th>Action</th></tr>
  ${D.commandes.map(x=>`<tr><td>${x.clientNom}</td><td>${x.produitNom}</td><td>${x.quantite}</td><td>${F(x.montant)}</td><td><span class="badge">${x.statut}</span></td><td>
  ${x.statut=='en_attente_magasin'&&peut('magasinier')?`<button class="vert" data-stock="${x.id}">Valider la sortie du stock</button>`:''}
  ${x.statut=='stock_valide'&&peut('comptable')?`<button data-facture="${x.id}">Générer la facture</button>`:''}
  </td></tr>`).join("")}</table>`;
 }

 if(vue=='factures')c=`<h1>Factures</h1>
  <table><tr><th>N°</th><th>Client</th><th>HT</th><th>TVA 18%</th><th>TTC</th></tr>
  ${D.factures.map(f=>`<tr><td>${f.numero}</td><td>${f.clientNom}</td><td>${F(f.ht)}</td><td>${F(f.tva)}</td><td><b>${F(f.ttc)}</b></td></tr>`).join("")}</table>
  <p>Pour créer une facture : menu Commandes, sur un bon validé par le magasinier.</p>`;

 if(vue=='encaissements')c=`<h1>Encaissements</h1><div class="box">
  <select id="encClient">${D.clients.map(x=>`<option value="${x.id}">${x.nom} doit ${F(x.solde)}</option>`).join("")}</select>
  <input id="encMontant" type="number" placeholder="Montant reçu">
  <select id="encMoyen"><option>Espèces</option><option>Flooz</option><option>T-Money</option><option>Virement</option></select>
  <button id="encaisser">Encaisser</button></div>
  <table><tr><th>Client</th><th>Montant</th><th>Moyen</th></tr>
  ${D.encaissements.map(e=>`<tr><td>${e.clientNom}</td><td>${F(e.montant)}</td><td>${e.moyen}</td></tr>`).join("")}</table>`;

 if(vue=='compta')c=`<h1>Journal comptable automatique</h1>
  <table><tr><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr>
  ${D.journal.map(j=>`<tr><td>${j.compte}</td><td>${j.libelle}</td><td>${j.debit?F(j.debit):''}</td><td>${j.credit?F(j.credit):''}</td></tr>`).join("")}</table>`;

 if(vue=='rapports')c=`<h1>Rapports du Patron</h1><div class="grid">
  <div class="box"><h2>${F(ventes)}</h2>Ventes</div><div class="box"><h2>${F(creances)}</h2>Créances clients</div>
  <div class="box"><h2>${F(D.encaissements.reduce((a,e)=>a+Number(e.montant||0),0))}</h2>Total encaissé</div>
  <div class="box"><h2>${F(tva)}</h2>TVA à reverser</div>
  <div class="box"><h2>${D.commandes.length}</h2>Commandes</div>
  <div class="box"><h2>${D.employes.length}</h2>Utilisateurs</div></div>`;

 $("app").innerHTML=`<div class="layout"><aside class="side"><h2>Gestion</h2>
 <p>${entreprise.nom}<br>${profil.nom} • ${profil.role}</p><nav>${menu()}
 <button id="out">🚪 Déconnexion</button></nav></aside><main class="main">${c}</main></div>`;
 $("out").onclick=()=>signOut(auth);
 document.querySelectorAll("[data-vue]").forEach(b=>b.onclick=()=>{vue=b.dataset.vue;ecran()});
 brancher();
}

function brancher(){
 if($("creerDep"))$("creerDep").onclick=async()=>{
  await addDoc(col("departements"),{nom:$("nomDep").value,createdAt:serverTimestamp()});
  await activite("Département créé : "+$("nomDep").value);ecran()};
 if($("creerEmp"))$("creerEmp").onclick=async()=>{try{
  if(!D.departements.length)return alert("Crée d'abord un département");
  const uid=await creerCompte($("emailEmp").value.trim(),$("passEmp").value);
  await setDoc(doc(db,"utilisateurs",uid),{nom:$("nomEmp").value,email:$("emailEmp").value.trim(),role:$("roleEmp").value,departement:$("depEmp").value,entrepriseId:profil.entrepriseId});
  await activite("Utilisateur créé : "+$("nomEmp").value);alert("Utilisateur créé");ecran()}catch(e){alert(e.message)}};
 if($("creerClient"))$("creerClient").onclick=async()=>{
  await addDoc(col("clients"),{nom:$("nomClient").value,telephone:$("telClient").value,tva:$("tvaClient").checked,solde:0,createdAt:serverTimestamp()});
  await activite("Client ajouté : "+$("nomClient").value);ecran()};
 if($("creerProd"))$("creerProd").onclick=async()=>{
  await addDoc(col("produits"),{nom:$("nomProd").value,quantite:Number($("qteProd").value),prix:Number($("prixProd").value),createdAt:serverTimestamp()});
  await activite("Entrée stock : "+$("nomProd").value);ecran()};
 if($("creerCmd"))$("creerCmd").onclick=async()=>{
  const cl=D.clients.find(x=>x.id==$("cmdClient").value),pr=D.produits.find(x=>x.id==$("cmdProd").value),q=Number($("cmdQte").value);
  if(!cl||!pr||q<1)return alert("Client, produit et quantité obligatoires");
  await addDoc(col("commandes"),{clientId:cl.id,clientNom:cl.nom,produitId:pr.id,produitNom:pr.nom,quantite:q,prix:pr.prix,montant:q*pr.prix,statut:"en_attente_magasin",commercial:profil.nom,createdAt:serverTimestamp()});
  await activite("Commande validée : "+cl.nom+" "+F(q*pr.prix));
  alert("Commande envoyée au Magasinier et au Comptable");ecran()};

 document.querySelectorAll("[data-stock]").forEach(b=>b.onclick=async()=>{
  const x=D.commandes.find(o=>o.id==b.dataset.stock),pr=D.produits.find(p=>p.id==x.produitId);
  if(!pr||pr.quantite<x.quantite)return alert("Stock insuffisant");
  await updateDoc(ref("produits",pr.id),{quantite:increment(-x.quantite)});
  await updateDoc(ref("commandes",x.id),{statut:"stock_valide",magasinier:profil.nom});
  await activite("Sortie stock validée : "+x.produitNom+" x"+x.quantite);
  alert("Stock mouvementé, le Comptable peut facturer");ecran()});

 document.querySelectorAll("[data-facture]").forEach(b=>b.onclick=async()=>{
  const x=D.commandes.find(o=>o.id==b.dataset.facture),cl=D.clients.find(c=>c.id==x.clientId);
  const avecTva=!!(cl&&cl.tva),ht=avecTva?Math.round(x.montant/1.18):x.montant,tva=avecTva?x.montant-ht:0,ttc=x.montant;
  const numero="FAC-"+Date.now().toString().slice(-6);
  await addDoc(col("factures"),{numero,commandeId:x.id,clientId:x.clientId,clientNom:x.clientNom,ht,tva,ttc,avecTva,createdAt:serverTimestamp()});
  await updateDoc(ref("clients",x.clientId),{solde:increment(ttc)});
  await updateDoc(ref("commandes",x.id),{statut:"facturee"});
  await addDoc(col("journal"),{compte:"411",libelle:"Facture "+numero+" "+x.clientNom,debit:ttc,credit:0,createdAt:serverTimestamp()});
  await addDoc(col("journal"),{compte:"701",libelle:"Vente "+numero,debit:0,credit:ht,createdAt:serverTimestamp()});
  if(tva)await addDoc(col("journal"),{compte:"443",libelle:"TVA 18% "+numero,debit:0,credit:tva,createdAt:serverTimestamp()});
  await activite("Facture générée "+numero+" "+F(ttc));
  alert("Facture "+numero+" générée, compta et compte client à jour");ecran()});

 if($("encaisser"))$("encaisser").onclick=async()=>{
  const cl=D.clients.find(x=>x.id==$("encClient").value),m=Number($("encMontant").value),moyen=$("encMoyen").value;
  if(!cl||m<1)return alert("Client et montant obligatoires");
  await addDoc(col("encaissements"),{clientId:cl.id,clientNom:cl.nom,montant:m,moyen,createdAt:serverTimestamp()});
  await updateDoc(ref("clients",cl.id),{solde:increment(-m)});
  await addDoc(col("journal"),{compte:moyen=='Espèces'?'571':'521',libelle:"Encaissement "+moyen+" "+cl.nom,debit:m,credit:0,createdAt:serverTimestamp()});
  await addDoc(col("journal"),{compte:"411",libelle:"Paiement client "+cl.nom,debit:0,credit:m,createdAt:serverTimestamp()});
  await activite("Encaissement "+cl.nom+" "+F(m));alert("Encaissement enregistré");ecran()};
}

onAuthStateChanged(auth,async user=>{
 if(!user)return login();
 if(user.uid===ADMIN)return superAdmin();
 const p=await getDoc(doc(db,"utilisateurs",user.uid));
 if(!p.exists()){await signOut(auth);return alert("Profil introuvable")}
 profil=p.data();
 const e=await getDoc(doc(db,"entreprises",profil.entrepriseId));
 if(!e.exists()||e.data().statut!='active'){await signOut(auth);return alert("Entreprise bloquée ou supprimée")}
 entreprise={id:e.id,...e.data()};vue='dashboard';ecran();
});
