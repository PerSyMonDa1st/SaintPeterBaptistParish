# Parish Office Local Node Setup & Operations Guide

## 1. Hardware & Prerequisites
- Dedicated Windows 11 or Ubuntu Linux mini-PC at the parish office (8 GB+ RAM recommended).
- Docker Desktop / Docker Engine v24+ with Docker Compose.
- Standard thermal receipt or A4 laser/inkjet printer connected to the office PC (browser print handles PDF Official Receipts, Celebrant Mass Intention Sheets, and Sacramental Certificates).

## 2. Initial Setup
1. Copy `.env.local-office.example` to `.env.local-office`.
2. Set identical `FILE_ENCRYPTION_KEY`, `QR_SIGNING_SECRET`, and `SYNC_SHARED_SECRET` values matching the Cloud deployment (`openssl rand -hex 32` for `FILE_ENCRYPTION_KEY`).
3. Set `CLOUD_SYNC_BASE_URL` to your production HTTPS cloud URL (e.g., `https://parish.example.org`).
4. Start the local stack:
   ```bash
   docker compose -f docker/docker-compose.local-office.yml up -d --build
   ```
5. Run migrations and initial seed on the local PostgreSQL container:
   ```bash
   docker compose -f docker/docker-compose.local-office.yml exec sync-worker npm run db:migrate
   docker compose -f docker/docker-compose.local-office.yml exec sync-worker npm run db:seed
   ```
6. Open `http://localhost:3000/admin` in the office browser and change the default `admin@spbp.local` password immediately.

## 3. Offline & Sync Operations
- When internet goes down, staff continues recording walk-in cash donations (`LOC-` OR series), Mass offertory counts, sacramental approvals, and encrypted document uploads uninterrupted.
- The `sync-worker` container automatically pushes queued `sync_outbox` rows, pulls online submissions, and replicates SHA-256 verified blobs as soon as connectivity returns.
- Staff can check queue depth or click **Sync Now** anytime at `/admin/sync`.

## 4. Backups & Key Rotation
- **Daily Database Backup**: `pg_dump -U spbp -Fc spbp_local > backup_$(date +%F).dump`
- **MinIO Storage Backup**: Sync MinIO `/data` volume to an encrypted external drive weekly.
- **Key Protection**: Store `FILE_ENCRYPTION_KEY` in an offline parish safe/password manager. Losing `FILE_ENCRYPTION_KEY` makes `CONFIDENTIAL` sacramental documents unrecoverable.

## 5. Cloud Node Deployment
- For production cloud hosting, use `docker/docker-compose.cloud.yml` (`app` + `postgres` + `notification-worker`) with `.env.cloud` populated using unique production secrets (`openssl rand -hex 32`), `APP_BASE_URL=https://...`, payment gateway keys, and SMTP/Resend credentials:
  ```bash
  docker compose -f docker/docker-compose.cloud.yml up -d --build
  docker compose -f docker/docker-compose.cloud.yml exec notification-worker npm run db:migrate
  ```
