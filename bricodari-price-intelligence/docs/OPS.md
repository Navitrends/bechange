# Ops — jobs, Postgres, monitoring, environnements

## Jobs
- UI : menu **Jobs** (progression, rapport CSV, relance)
- API : `GET /api/jobs`, `GET /api/jobs/{id}/report.csv`, `POST /api/jobs/{id}/retry`

## Postgres + backup
Local (SQLite) : `DATABASE_URL=sqlite:///./bricodari.db`

Prod (Docker) :
```bash
cp .env.prod.example .env.prod
docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

Backup :
```bash
# Linux/macOS
./scripts/backup_postgres.sh

# Windows PowerShell
./scripts/backup_postgres.ps1
```
Fichiers dans `./backups/`.

## Monitoring
Variables `.env` / Settings :
- `SLACK_WEBHOOK_URL`
- `ALERT_EMAIL_TO` + `SMTP_*`

Déclenché automatiquement si sync Woo `failed` / `completed_with_errors`.
Test : Settings → **Tester les alertes** / **Vérifier Woo**.
Santé : `GET /api/health` (DB + dernier sync).

## Environnements
| Env | Fichiers | Port API typique |
|-----|----------|------------------|
| local | `.env` + SQLite | 8000 |
| demo | `.env.demo` + `docker-compose.demo.yml` | 8098 |
| prod | `.env.prod` + `docker-compose.prod.yml` | 8000 |

Demo :
```bash
cp .env.demo.example .env.demo
docker compose -f docker-compose.yml -f docker-compose.demo.yml --env-file .env.demo up -d --build
```

Les données demo (`pgdata_demo`, `uploads-demo`, `data-demo`) sont séparées de la prod.
