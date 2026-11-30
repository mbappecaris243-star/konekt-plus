# Centre de gestion Konekt+

Site indépendant destiné à être déployé séparément de l’application Konekt+. Il se connecte au même projet Supabase, mais possède son propre build et sa propre URL. L’accès à l’interface est réservé aux comptes listés dans `public.platform_admins`.

## Déploiement séparé sur Netlify

Dans Netlify, crée un nouveau site depuis le dépôt GitHub `mbappecaris243-star/konekt-plus`, puis configure **Base directory** sur `operations-center`, **Build command** sur `npm run build` et **Publish directory** sur `dist`. Définis les variables d’environnement `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` à partir de Supabase → Project Settings → API. Ce sont l’URL du projet et la clé publiable (`anon`/`publishable`), jamais la `service_role`.

## Activation Supabase

1. Exécute la migration `supabase/migrations/202611300040_platform_operations_center.sql` dans Supabase → SQL Editor.
2. Enregistre ton utilisateur comme administrateur en remplaçant l’adresse ci-dessous par l’adresse de connexion Supabase :

   ```sql
   insert into public.platform_admins(user_id, alert_email)
   select id, email from auth.users where lower(email) = lower('TON-EMAIL-SUPABASE')
   on conflict (user_id) do update set alert_email = excluded.alert_email;
   ```

3. Déploie la fonction d’alerte `supabase/functions/admin-alert-email` avec la CLI Supabase. Pour l’envoi d’e-mails, configure les secrets `RESEND_API_KEY` et `ALERT_FROM_EMAIL` avec une adresse d’expédition vérifiée. Aucun abonnement n’est souscrit par ce projet.
4. Connecte-toi au site de gestion avec le compte administrateur. Les contrôles se répètent chaque minute tant que le centre reste ouvert.

Le contrôle depuis le navigateur s’arrête à la fermeture du centre. Une surveillance 24 h/24 demandera un moniteur externe ou une tâche planifiée côté serveur.

## Statistiques et contrôle audio

Exécute ensuite `supabase/migrations/202611300041_platform_observability.sql` dans le SQL Editor du même projet Konekt+. Elle ajoute des indicateurs agrégés (comptes, présence récente, salons, volumes de messages/stories) ainsi que la liste des partages audio actifs et l’action administrateur d’arrêt d’une diffusion. Elle ne donne accès ni aux mots de passe ni au contenu des conversations.

La durée exacte d’utilisation par compte n’est pas enregistrée par Konekt+ et ne peut donc pas être reconstituée. Le tableau montre la présence récente, pas des heures d’usage individuelles.

Le centre doit être redéployé après la mise à jour du dépôt GitHub. La nouvelle migration SQL doit être exécutée séparément dans Supabase pour activer les statistiques et le contrôle audio.

## Activation des modules ajoutés

La migration `supabase/migrations/202611300041_platform_observability.sql` active les statistiques agrégées, les tendances sur 7 jours, les diffusions audio actives, l’arrêt administrateur synchronisé et la boîte de demandes au service client. Exécute-la dans le SQL Editor Supabase **après** la migration 040 déjà appliquée. Elle ne donne accès ni aux mots de passe ni au contenu des conversations.

Les heures exactes d’utilisation par compte ne sont pas enregistrées. Le tableau affiche les comptes vus récemment et les volumes globaux, sans inventer des durées individuelles. Les demandes de support sont envoyées depuis Paramètres du compte → Contacter le service client. Le lien « Mot de passe oublié » envoie un e-mail de récupération ; le centre ne voit jamais le mot de passe.
