import { MigrationInterface, QueryRunner } from 'typeorm';

// Merges `profiles` into `users`. The column changes are generated; copying the data
// and dropping `profiles` are hand-written, because TypeORM never drops tables it no
// longer knows about and the generated part alone would leave the data behind.
export class MergeProfilesIntoUsers1795795562512 implements MigrationInterface {
  name = 'MergeProfilesIntoUsers1795795562512';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "profile_status" character varying(16) NOT NULL DEFAULT 'draft'`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "display_name" character varying(50)`,
    );
    await queryRunner.query(`ALTER TABLE "users" ADD "date_of_birth" date`);
    await queryRunner.query(
      `ALTER TABLE "users" ADD "gender" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "show_gender_on_profile" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "interested_in" character varying(16) array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "bio" character varying(500)`,
    );

    // Hand-written: copy every existing profile onto its user row.
    await queryRunner.query(`
      UPDATE "users" u SET
        "profile_status"         = p."status",
        "display_name"           = p."display_name",
        "date_of_birth"          = p."date_of_birth",
        "gender"                 = p."gender",
        "show_gender_on_profile" = p."show_gender_on_profile",
        "interested_in"          = p."interested_in",
        "bio"                    = p."bio"
      FROM "profiles" p
      WHERE p."user_id" = u."id"`);

    await queryRunner.query(`DROP TABLE "profiles"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Recreate profiles (as left by CreateUsersAndDatingSettings), copy data back, drop the columns.
    await queryRunner.query(
      `CREATE TABLE "profiles" ("user_id" uuid NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'draft', "display_name" character varying(50), "date_of_birth" date, "gender" character varying(16), "show_gender_on_profile" boolean NOT NULL DEFAULT true, "interested_in" character varying(16) array NOT NULL DEFAULT '{}', "bio" character varying(500), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9e432b7df0d182f8d292902d1a2" PRIMARY KEY ("user_id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "profiles" ADD CONSTRAINT "FK_9e432b7df0d182f8d292902d1a2" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(`
      INSERT INTO "profiles" ("user_id", "status", "display_name", "date_of_birth", "gender", "show_gender_on_profile", "interested_in", "bio")
      SELECT "id", "profile_status", "display_name", "date_of_birth", "gender", "show_gender_on_profile", "interested_in", "bio" FROM "users"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "bio"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "interested_in"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "show_gender_on_profile"`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "gender"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "date_of_birth"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "display_name"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "profile_status"`);
  }
}
