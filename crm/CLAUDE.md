# GET CRM (Laravel 13)

CRM sur mesure de Globale Explore Tours, dans le même dépôt que le site Next.js (dossier `crm/`, hors du build Vercel).

- Cahier des charges et décisions validées : `C:\Users\pc\Documents\JalimX\clients\Globale explore tours\crm\` (les décisions priment sur le .docx).
- Règles de gestion RG1–RG30 : implémentées dans `app/Models`, `app/Services`, `app/Policies` ; chaque règle sensible a un test dans `tests/Feature`.
- Montants en centimes (entiers), jamais de flottant. Droits vérifiés côté serveur (Policies + `scopeVisibleTo`).
- Tests : `php artisan test`. Dev local : SQLite ; production prévue : PostgreSQL sur Railway (UE).
- Ne jamais lire ni copier les fichiers sensibles du dossier administratif (identifiants, RIB).
