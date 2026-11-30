# Notifications push Konekt+

Les notifications en arrière-plan nécessitent le service worker, la migration SQL, la fonction Edge et une paire de clés VAPID. L’icône/installation et l’interface sont déjà dans `dist`.

## 1. Base de données

Dans Supabase → SQL Editor → **New query**, colle et exécute le contenu de :

`supabase/migrations/202611280030_push_subscriptions.sql`

Cela crée la table des abonnements push. Les règles RLS limitent chaque abonnement à son propriétaire.

## 2. Générer les clés VAPID (sur ton ordinateur)

Dans un terminal avec Node.js :

```sh
npx web-push generate-vapid-keys
```

Garde la clé privée secrète. Ne la colle jamais dans Netlify, le code source ou le navigateur.

## 3. Déployer la fonction Edge Supabase

Les secrets `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` peuvent être ajoutés dans **Supabase → Edge Functions → Secrets**. La clé privée reste uniquement dans Supabase.

Pour publier `send-push`, utilise le fichier `supabase/functions/send-push/index.ts` avec la Supabase CLI ou colle son contenu dans **Edge Functions → Deploy a new function → Via Editor**. Le nom de la fonction doit être exactement `send-push`.

La fonction authentifie l’expéditeur et vérifie qu’il appartient au salon avant d’envoyer aux autres membres.

## 4. Publier le front-end

Pour un site relié à Git, ajoute `VITE_VAPID_PUBLIC_KEY` dans Netlify → Site configuration → Environment variables, puis déclenche une nouvelle compilation.

Pour un déploiement manuel par ZIP/Netlify Drop, une variable Netlify ne recompilera pas le JavaScript. Après extraction du ZIP, ouvre `runtime-config.js` avec le Bloc-notes, remplace la valeur vide dans `VAPID_PUBLIC_KEY: ''` par ta clé publique entre apostrophes, enregistre, puis déploie le contenu du dossier. N’ajoute jamais la clé privée au site.

Sur chaque appareil, installe Konekt+, connecte-toi, puis choisis **Paramètres du compte → Confidentialité & sécurité → Activer les notifications sur cet appareil** et accepte la permission système.

Les notifications push permettent d’être averti hors de l’onglet. Pour répondre à un appel quand l’application n’est pas active, le système d’appel devra aussi enregistrer durablement la signalisation WebRTC; cette livraison ajoute l’alerte d’appel push, mais le navigateur ne peut pas garder un appel WebRTC vivant lorsque le processus est arrêté.
