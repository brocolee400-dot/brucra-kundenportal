# PocketBase Setup (`https://pb-portal.bructa.de/`)

1. Öffne das PocketBase Admin-Dashboard unter `https://pb-portal.bructa.de/_/`.
2. Gehe zu **Settings -> Import collections** und lade die Datei `pocketbase/pb_schema.json` hoch (ohne *Delete missing collections and fields* zu aktivieren, falls bereits andere Collections existieren).
3. In der Collection `users` werden ausschließlich die beiden Bool-Felder `is_admin` und `is_customer` verwendet (`is_admin = true` -> Admin-Panel, `is_customer = true` oder beide `false` -> Kundenportal).
4. Die API-Regeln prüfen serverseitig `@request.auth.is_admin = true` und verhindern, dass sich Nutzer bei der Registrierung oder Profilbearbeitung selbst `is_admin` oder `is_customer` setzen.
