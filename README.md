# 📊 Tableau de Bord KPIs des Processus

Dashboard interactif avec synchronisation en temps réel via Firebase.

---

## 🚀 Étapes d'installation complètes

### ÉTAPE 1 — Installer Node.js

Télécharge et installe Node.js depuis : https://nodejs.org  
Choisis la version **LTS (recommandée)**.

Vérifie l'installation dans le terminal :
```bash
node --version
npm --version
```

---

### ÉTAPE 2 — Créer le projet Firebase

1. Va sur **https://console.firebase.google.com**
2. Clique sur **"Ajouter un projet"**
3. Donne un nom (ex: `tableau-bord-kpis`) → Continuer
4. Active ou désactive Google Analytics (peu importe) → **Créer le projet**

---

### ÉTAPE 3 — Configurer Authentication (Login)

Dans la console Firebase :

1. Menu gauche → **Authentication** → **Commencer**
2. Onglet **"Sign-in method"**
3. Clique sur **"E-mail/Mot de passe"** → **Activer** → Enregistrer

➡️ Crée ensuite ton premier compte admin :
- Onglet **"Utilisateurs"** → **"Ajouter un utilisateur"**
- Entre ton e-mail et un mot de passe → **Ajouter un utilisateur**

---

### ÉTAPE 4 — Configurer Firestore (Base de données)

1. Menu gauche → **Firestore Database** → **Créer une base de données**
2. Choisis **"Démarrer en mode test"** → Suivant
3. Choisis la région la plus proche (ex: `europe-west3`) → **Activer**

Ensuite, configure les règles de sécurité :
- Onglet **"Règles"** dans Firestore
- Remplace le contenu par :

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /kpi_rows/{docId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

- Clique **"Publier"**

---

### ÉTAPE 5 — Récupérer les clés Firebase

1. Dans la console Firebase → ⚙️ **Paramètres du projet** (icône engrenage)
2. Onglet **"Général"** → Descends jusqu'à **"Vos applications"**
3. Clique sur **"</>"** (Ajouter une application Web)
4. Donne un nom → **Enregistrer l'application**
5. Copie le bloc `firebaseConfig` affiché

---

### ÉTAPE 6 — Configurer le projet VS Code

Ouvre le fichier **`src/firebase-config.js`** et remplace les valeurs :

```js
export const firebaseConfig = {
  apiKey:            "COLLE_TON_API_KEY_ICI",
  authDomain:        "COLLE_TON_AUTH_DOMAIN_ICI",
  projectId:         "COLLE_TON_PROJECT_ID_ICI",
  storageBucket:     "COLLE_TON_STORAGE_BUCKET_ICI",
  messagingSenderId: "COLLE_TON_MESSAGING_SENDER_ID_ICI",
  appId:             "COLLE_TON_APP_ID_ICI"
};
```

---

### ÉTAPE 7 — Installer les dépendances

Dans le terminal VS Code (`Ctrl + `` ` ``), dans le dossier du projet :

```bash
npm install
```

---

### ÉTAPE 8 — Importer les données dans Firebase (une seule fois)

Ce script importe toutes les données Excel dans Firestore :

```bash
node src/seed.js
```

✅ Tu verras dans le terminal :
```
🚀 Import des données...
  ✅ Trésorerie — 81 lignes importées
  ✅ Secrétariat — 99 lignes importées
  ...
✅ Import terminé : 981 lignes au total.
```

> ⚠️ Lance ce script **une seule fois**. Si tu relances, il détecte que les données existent déjà et s'arrête.

---

### ÉTAPE 9 — Lancer le projet en local

```bash
npm run dev
```

Ouvre ton navigateur sur : **http://localhost:5173**

---

### ÉTAPE 10 — Déployer sur GitHub Pages (partage en ligne)

#### A. Initialiser Git et pousser sur GitHub

```bash
git init
git add .
git commit -m "Initial commit - Tableau de bord KPIs"
```

Va sur **https://github.com** → **"New repository"**  
Donne un nom → **Create repository**

```bash
git remote add origin https://github.com/TON_USERNAME/NOM_DU_REPO.git
git branch -M main
git push -u origin main
```

#### B. Build du projet

```bash
npm run build
```

Cela crée un dossier `dist/` avec les fichiers optimisés.

#### C. Déployer sur GitHub Pages

```bash
npm install --save-dev gh-pages
```

Ajoute dans `package.json`, dans la section `"scripts"` :
```json
"deploy": "gh-pages -d dist"
```

Puis :
```bash
npm run build
npm run deploy
```

Attends 2-3 minutes → Ton dashboard sera accessible sur :
**https://TON_USERNAME.github.io/NOM_DU_REPO/**

---

## 📁 Structure du projet

```
kpis-project/
├── index.html              ← Page principale (login + dashboard)
├── package.json            ← Dépendances npm
├── vite.config.js          ← Configuration Vite
├── .gitignore              ← Fichiers ignorés par Git
├── README.md               ← Ce fichier
└── src/
    ├── firebase-config.js  ← ⚠️ À remplir avec tes clés Firebase
    ├── app.js              ← Logique principale (auth + Firestore)
    ├── seed.js             ← Import initial des données (1 seule fois)
    ├── style.css           ← Styles (design Power BI)
    └── logo.png            ← Logo de l'organisation
```

---

## ✨ Fonctionnalités

- 🔐 **Login sécurisé** (Email + Mot de passe via Firebase Auth)
- 🔄 **Synchronisation temps réel** entre tous les appareils
- 📊 **8 processus** avec onglets de navigation
- 🔍 **Filtre par KPI** avec graphique d'évolution mensuelle
- 📈 **Graphiques** (barres par type, donut par statut)
- ✏️ **Modification** des données en temps réel
- 🗑️ **Suppression** d'entrées
- ➕ **Ajout** de nouvelles lignes
- 💾 **Export JSON** des données

---

## ❓ Problèmes fréquents

| Problème | Solution |
|----------|----------|
| `npm: command not found` | Installe Node.js depuis nodejs.org |
| Erreur Firebase auth | Vérifie les clés dans `firebase-config.js` |
| "Permission denied" Firestore | Vérifie les règles de sécurité (Étape 4) |
| Données vides après seed | Vérifie la console Firebase → Firestore → `kpi_rows` |
| Page blanche sur GitHub Pages | Lance `npm run build` avant `npm run deploy` |
