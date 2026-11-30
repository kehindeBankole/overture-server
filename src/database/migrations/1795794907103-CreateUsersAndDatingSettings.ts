import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsersAndDatingSettings1795794907103 implements MigrationInterface {
  name = 'CreateUsersAndDatingSettings1795794907103';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "email" character varying(254) NOT NULL, "password_hash" character varying, "rules_accepted_at" TIMESTAMP WITH TIME ZONE, "rules_version" character varying(32), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "dating_settings" ("user_id" uuid NOT NULL, "mode" character varying(16), "agent_opt_in" boolean NOT NULL DEFAULT false, "agent_consent_at" TIMESTAMP WITH TIME ZONE, "agent_consent_version" character varying(32), "shared_topics" character varying(32) array NOT NULL DEFAULT '{}', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_46937eb74238ac8f352f5c37f93" PRIMARY KEY ("user_id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" ADD CONSTRAINT "FK_46937eb74238ac8f352f5c37f93" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    // Hand-written: profiles created before the users table existed have no matching
    // user row, and the foreign key below would fail on them.
    await queryRunner.query(
      `DELETE FROM "profiles" WHERE "user_id" NOT IN (SELECT "id" FROM "users")`,
    );
    await queryRunner.query(
      `ALTER TABLE "profiles" ADD CONSTRAINT "FK_9e432b7df0d182f8d292902d1a2" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "profiles" DROP CONSTRAINT "FK_9e432b7df0d182f8d292902d1a2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" DROP CONSTRAINT "FK_46937eb74238ac8f352f5c37f93"`,
    );
    await queryRunner.query(`DROP TABLE "dating_settings"`);
    await queryRunner.query(`DROP TABLE "users"`);
  }
}
