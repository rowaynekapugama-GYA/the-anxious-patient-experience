import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * v1.22.0: additive only, safe to run more than once.
 *   - Site Settings gets Socials > Instagram link, used in the email signatures. It starts blank, which uses the
 *     default in src/site.config.ts. Nothing on the website shows it.
 * Nothing else is changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "socials_instagram" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "site_settings" DROP COLUMN IF EXISTS "socials_instagram";`)
}
