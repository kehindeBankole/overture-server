import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProfiles1795790893279 implements MigrationInterface {
  name = 'CreateProfiles1795790893279';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "profiles" ("user_id" uuid NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'draft', "display_name" character varying(50), "date_of_birth" date, "gender" character varying(16), "show_gender_on_profile" boolean NOT NULL DEFAULT true, "interested_in" character varying(16) array NOT NULL DEFAULT '{}', "bio" character varying(500), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9e432b7df0d182f8d292902d1a2" PRIMARY KEY ("user_id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "profiles"`);
  }
}
