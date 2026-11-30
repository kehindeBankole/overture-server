import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProfileDetails1795910130895 implements MigrationInterface {
  name = 'AddProfileDetails1795910130895';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "relationship_goal" character varying(16)`,
    );
    await queryRunner.query(`ALTER TABLE "users" ADD "height_cm" smallint`);
    await queryRunner.query(
      `ALTER TABLE "users" ADD "job_title" character varying(60)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "education" character varying(60)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "hometown" character varying(60)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "area" character varying(60)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "languages" character varying(16) array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "religion" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "drinking" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "smoking" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "has_children" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "family_plans" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "interests" character varying(32) array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "prompts" jsonb NOT NULL DEFAULT '[]'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "prompts"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "interests"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "family_plans"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "has_children"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "smoking"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "drinking"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "religion"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "languages"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "area"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "hometown"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "education"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "job_title"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "height_cm"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "relationship_goal"`,
    );
  }
}
