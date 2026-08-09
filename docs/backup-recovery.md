# Karixo Backup & Recovery Strategy

## Objectives

- **RPO:** حداکثر از دست رفتن داده قابل قبول: ۱۵ دقیقه
- **RTO:** زمان بازیابی هدف: کمتر از ۱ ساعت برای رخدادهای معمول
- **Scope:** کاربران، درخواست‌ها، پیشنهادات، تراکنش‌ها، Escrow، پیام‌ها، مدارک، گزارش حسابرسی

## PostgreSQL Backups

### Daily Full Backup

```bash
pg_dump "$DATABASE_URL" --format=custom --file="karixo-$(date +%Y-%m-%d).dump"
```

### WAL Archiving

در محیط تولید، WAL archiving باید فعال باشد تا امکان Point-in-Time Recovery فراهم شود.

### Retention

- پشتیبان روزانه: ۳۰ روز
- پشتیبان هفتگی: ۱۲ هفته
- پشتیبان ماهانه: ۱۲ ماه

## Storage Backups

فایل‌های مدارک، تصاویر پروفایل، رسیدها و فایل‌های چت باید در Cloud Storage با versioning نگهداری شوند.

## Recovery Process

1. Incident identification
2. Freeze write operations if data corruption suspected
3. Restore latest full backup
4. Replay WAL to target timestamp
5. Run data integrity checks
6. Verify `/api/health` and `/api/system/status`
7. Re-enable traffic
8. Produce audit report

## Export Capability

Admin exports should include:

- Users
- Requests
- Transactions
- Settlements
- Disputes
- Audit logs

All exports must be permission-protected and logged in `audit_logs`.

## Disaster Recovery Drills

- Monthly restore drill to staging database
- Quarterly full disaster recovery exercise
- Automated backup verification with checksum validation
