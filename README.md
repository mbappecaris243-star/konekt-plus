# Konekt+

MVP Web en français. React et Vite pour l’interface, Supabase pour Auth, Postgres, Realtime et Storage. L’interface sombre s’adapte à la largeur de l’écran.

## Essayer la démo compilée

Depuis le dossier extrait, lancez `node scripts/demo.mjs` puis ouvrez http://127.0.0.1:4173. La démo incluse fonctionne avec Node.js seul. Le bouton **Démo** en haut simule une coupure.

## Développer

Prérequis : Node.js 22 ou plus récent et pnpm.

    pnpm install
    pnpm dev

Sans configuration, l’application ouvre une démonstration locale avec des discussions d’exemple. Une version configurée peut également ouvrir la démo avec `?demo=1`.

Pour tester le rechargement de page hors connexion, servez le build de production une première fois en ligne.

    pnpm build
    pnpm preview

Le service worker demande HTTPS ou localhost. Il faut ouvrir la page une première fois et laisser son installation se terminer. Une première visite sur un appareil déjà hors connexion ne peut pas charger l’application.

## Activer Supabase

1. Créez un projet Supabase puis appliquez les quinze migrations dans `supabase/migrations/` dans l’ordre de leur numéro dans le SQL Editor ou par la CLI Supabase. La migration 013 enregistre l’identifiant choisi et l’avatar à l’inscription, 014 porte les stories à 50 Mo et 015 ajoute le comptage privé des vues.
2. Copiez `.env.example` vers `.env.local` et renseignez l’URL et la clé publiable de votre projet. Utilisez uniquement une clé publique dans le frontend. Pour un hébergement statique, définissez ces variables avant la compilation.
3. Dans Supabase Auth, configurez l’URL du site et les URL de redirection autorisées pour localhost et votre domaine. Conservez la confirmation e-mail pour un déploiement réel et configurez votre SMTP selon vos besoins.
4. Réglez la limite d’envoi Storage en fonction de votre plan et de la taille souhaitée. Pour un hôte Storage personnalisé, indiquez l’URL TUS complète dans `VITE_SUPABASE_TUS_URL`.
5. Ouvrez deux sessions distinctes, inscrivez deux comptes, puis clique sur **Ajouter une personne**. Cherche le nom du second compte ou son identifiant affiché dans **Mon compte**. Sélectionne la catégorie puis le résultat pour ouvrir la discussion.

## Centre de gestion Konekt+

- Le centre privé est disponible à `/admin.html` après déploiement du build. Il reprend l’authentification Supabase et refuse l’accès à tout compte qui n’est pas inscrit comme administrateur.
- Appliquez la migration `202611300040_platform_operations_center.sql` depuis le SQL Editor Supabase. Ajoutez ensuite votre compte avec cette requête en remplaçant l’adresse par celle utilisée pour vous connecter :

      insert into public.platform_admins(user_id, alert_email)
      select id, email from auth.users where lower(email) = lower('VOTRE-EMAIL')
      on conflict (user_id) do update set alert_email = excluded.alert_email;

- Les contrôles web, base, Auth, Storage et Realtime tournent chaque minute pendant qu’un administrateur garde le centre ouvert. Les pannes et rétablissements sont historisés. Les erreurs JavaScript des utilisateurs connectés sont remontées en diagnostics, avec limitation de débit et filtrage des secrets courants.
- Pour recevoir aussi les alertes par e-mail, déployez `supabase/functions/admin-alert-email` puis configurez les secrets Supabase `RESEND_API_KEY` et `ALERT_FROM_EMAIL` (adresse d’expédition vérifiée chez Resend). Aucun abonnement n’est créé par le code. Sans ces secrets, le centre conserve les incidents et indique que l’e-mail n’a pas pu partir.
- Cette supervision depuis le navigateur s’interrompt quand le centre est fermé. Pour une alerte continue 24 h/24, il faudra ensuite un moniteur externe ou une tâche planifiée côté hébergement.


## Amitiés, Hubs et apparence

- **Toutes** affiche les discussions et les Hubs. **Perso** et **Travail / Pro** filtrent les discussions individuelles. **Hubs** regroupe les espaces à plusieurs.
- Le bouton **+** cherche les comptes inscrits par nom complet ou par **@ID**. Les résultats montrent l’avatar, le nom, l’identifiant et un statut de présence approximatif. **Discuter** ouvre une conversation directement. **Inviter** crée une demande indépendante de la messagerie. Le destinataire peut l’accepter dans la même fenêtre. Après acceptation, chacun peut classer l’autre depuis les résultats ou le profil de contact, sans changer son classement chez l’autre.
- **Créer un Hub** propose un Hub de travail, avec discussion et tâches, ou un Hub de conversation, avec le chat et un appartement meublé en 3D. Sélectionnez des amis ou ajoutez des membres par @ID. Dans le salon, cliquez sur le sol ou utilisez les flèches pour vous déplacer. Les commandes de caméra permettent de tourner la vue ou de l’agrandir. Les avatars hors ligne se couchent dans le coin repos. La vue 3D utilise Three.js et requiert WebGL 2. Les réactions s’affichent au-dessus de l’avatar. Les autres avatars sont rafraîchis toutes les deux secondes et passent au coin repos environ 75 secondes après la dernière présence reçue.
- Dans un Hub de conversation, les boutons **S’asseoir** et **Dormir** partagent ta posture avec les autres membres. **Jardin** ouvre un environnement de jardin avec un prototype Ludo amical sans mise d’argent. Le Ludo avec argent réel et les dépôts ne sont pas activés.
- Jardin et appartement sont des lieux distincts. Chaque membre doit choisir **Sortir au jardin** pour apparaître dans le jardin. Dormir n’est proposé que dans l’appartement. La posture assise place l’avatar sur le canapé ou le banc.
- Le **Super Ludo** contient le plateau à quatre couleurs, les pions, les sorties au 6, les captures, les cases étoile, les couloirs d’arrivée et la victoire. Le plateau s’adapte à la hauteur disponible. Quatre difficultés règlent le comportement des adversaires IA et quatre styles habillent les pions. Les playlists du Ludo, du jardin et de l’appartement sont séparées; leurs fichiers importés sont conservés dans IndexedDB jusqu’à suppression manuelle, et tournent à la suite en boucle. Il se joue localement sur un seul appareil pour le moment. Les invitations entre appareils et les mises en argent réel ne sont pas activées.
- **Ma story** ouvre le formulaire **Ajouter un statut** pour publier texte, photo ou vidéo jusqu’à 50 Mo. Les fichiers de la démo restent dans IndexedDB du navigateur; avec Supabase, ils sont stockés dans le bucket privé. Les stories disparaissent après 24 heures. Le compteur de vues démarre à `0 vues` et compte chaque ami une seule fois après consultation; la lecture est plein écran.
- À l’inscription, l’identifiant contient de 9 à 16 lettres, chiffres ou tirets bas. La personnalisation d’avatar permet de choisir le teint, la morphologie, la coiffure, les vêtements, leurs couleurs et des accessoires.
- Les messages vocaux peuvent être enregistrés, envoyés et écoutés. Les appels audio WebRTC sont disponibles dans une conversation privée quand les deux comptes ont appliqué les migrations et autorisé le microphone.
- Dans une discussion, le menu d’un message permet **Supprimer pour moi** ou, pour l’auteur, **Supprimer pour tous**. La corbeille d’une conversation la masque seulement dans ta propre liste.
- Dans **Paramètres du compte**, modifie le nom visible, l’identifiant @unique et les règles de visibilité des stories, de présence et de confirmations de lecture.
- Dans **Apparence et photo**, **Mode transparent** rend les panneaux plus translucides. Le choix d’une photo de profil ouvre un recadrage carré avec zoom avant validation.
- Dans **Paramètres du compte → Apparence et photo**, ajoutez, remplacez ou supprimez une photo. Séparez l’arrière-plan de l’application (fond proposé ou photo personnelle), la teinte des panneaux, la couleur des bulles envoyées et le fond du chat. Dans **Créer ou modifier mon avatar**, choisissez le teint, la coiffure, les vêtements, les couleurs et les accessoires. Le même avatar est utilisé dans les Hubs. En mode connecté, les réglages sont associés au compte. Dans la démo, ils restent dans le navigateur.
- La démo inclut **Salon Konekt+**, une demande reçue de Lina et des comptes d’exemple. L’inscription, les invitations entre personnes réelles et le salon partagé utilisent Supabase. Appliquez les migrations dans leur ordre et redémarrez l’application avec les variables du projet.

## Architecture

| Élément | Responsabilité |
| --- | --- |
| `src/main.jsx` | Auth, discussions, portefeuille, panneau de tâches et envoi de pièces jointes |
| `src/data.js` | Adaptateur Supabase, cache par compte et téléversement TUS |
| `src/credits.js` | Réservations locales, solde disponible et synchronisation de la démo |
| `src/style.css` | Interface sombre et mise en page responsive |
| `vite.config.js` | Build et service worker qui prépare les fichiers nécessaires à l’ouverture hors connexion |
| `supabase/migrations/` | Schéma Postgres, accès par membre, crédit initial, débits atomiques, tâches et préparation des recharges |

## Crédit et synchronisation

- La création du compte crédite le portefeuille de 200 crédits et inscrit un mouvement de bienvenue. Les envois en ligne n’ont aucun coût ni quota applicatif.
- La coupure du réseau de l’appareil est détectée par les événements du navigateur et une sonde HTTP. Les textes mis en file pendant le mode hors connexion réservent 10 crédits locaux par message. Une fois connecté, le serveur valide l’appartenance à la discussion et effectue le débit avec l’enregistrement dans une seule transaction. L’identifiant du message protège les relances contre les doubles débits.
- La file persiste par compte dans le navigateur. Les Web Locks sérialisent les opérations entre onglets compatibles. Deux appareils hors ligne peuvent réserver le même solde à partir de snapshots différents. Postgres tranche au retour du réseau. Un message que le serveur refuse reste visible en échec et peut être retiré.
- Le chemin hors connexion du MVP est la file locale, avec livraison au retour d’Internet tant que l’application est ouverte ou à sa réouverture. Le frontend annonce le mode dans lequel l’envoi a été engagé. Le serveur ne peut pas prouver l’état réseau passé du navigateur. Cela convient à une file d’attente Web et ne doit pas servir de justificatif de facturation pour une future passerelle SMS.
- Le navigateur conserve l’historique récent en clair sur l’appareil, ainsi que les messages en attente. Le tableau de bord affiche les 500 derniers messages accessibles et les 500 premières échéances. L’effacement du stockage du site supprime les envois qui n’ont pas encore été synchronisés.
- Les pièces jointes partent en ligne depuis le fichier original, en blocs TUS de 6 Mio, avec progression et nouvelle tentative dans l’onglet. Elles sont protégées par les règles d’accès au bucket et téléchargées via une URL signée. Les limites finales dépendent du projet Supabase. Voir [la documentation des téléversements résumables](https://supabase.com/docs/guides/storage/uploads/resumable-uploads).
- Un clic droit, un appui long ou le bouton d’options permet de convertir un message livré en tâche partagée. Les tâches et les discussions sont administrées en ligne.

## Branchement Mobile Money

Le portefeuille affiche les packs de 500 et 2 000 crédits. Pour activer la recharge, reliez le choix du pack à un endpoint serveur authentifié. Cet endpoint crée l’ordre chez le prestataire, avec un tarif et une devise contrôlés côté serveur. Le webhook vérifie la signature, le statut réglé, le montant, la devise et la correspondance entre le paiement, le compte et le pack. Il appelle ensuite `apply_confirmed_recharge(account_id, payment_id, pack)` avec le rôle serveur `service_role`. Préfixez `payment_id` par le nom du prestataire. La transaction traite chaque identifiant de paiement une seule fois. Le navigateur n’a aucun droit d’exécution sur cette fonction.

## Parcours de vérification

Exécutez `pnpm test` pour vérifier la file locale et les opérations SQL dans un Postgres embarqué.

- Démo : envoyez un texte connecté et vérifiez que le solde reste à 200. Simulez la coupure, envoyez 20 messages, vérifiez le solde à 0 et la modale au 21ᵉ. Réactivez la connexion et vérifiez que la file disparaît sans second débit.
- Avec Supabase : ouvrez les deux comptes, envoyez un texte, confirmez sa réception en temps réel, créez puis cochez une tâche depuis l’autre compte, et vérifiez le téléchargement d’un fichier de plus de 6 Mio.
- Vérifiez la reprise après actualisation en mode hors connexion à partir d’un build de production déjà chargé.

