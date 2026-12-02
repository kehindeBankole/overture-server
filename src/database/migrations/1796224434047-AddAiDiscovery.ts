import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAiDiscovery1796224434047 implements MigrationInterface {
  name = 'AddAiDiscovery1796224434047';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "recommendation_runs" ("user_id" uuid NOT NULL, "requested_at" TIMESTAMP WITH TIME ZONE, "started_at" TIMESTAMP WITH TIME ZONE, "finished_at" TIMESTAMP WITH TIME ZONE, "model" character varying(64), "error" character varying(500), CONSTRAINT "PK_dbb5052b9dc12456f65426e6dc2" PRIMARY KEY ("user_id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "recommendations" ("viewer_id" uuid NOT NULL, "candidate_id" uuid NOT NULL, "rank" smallint NOT NULL, "reasons" character varying(160) array NOT NULL DEFAULT '{}', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_992d3ff57f8427ea2f4a36e2982" PRIMARY KEY ("viewer_id", "candidate_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "recommendations_candidate" ON "recommendations"  ("candidate_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" ADD "looking_for" character varying(300)`,
    );
    await queryRunner.query(
      `ALTER TABLE "recommendation_runs" ADD CONSTRAINT "FK_dbb5052b9dc12456f65426e6dc2" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "recommendations" ADD CONSTRAINT "FK_f69729f01d4bc616a679b793ac8" FOREIGN KEY ("viewer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "recommendations" ADD CONSTRAINT "FK_f8b9a31a8ab5477c4babdcb8411" FOREIGN KEY ("candidate_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "recommendations" DROP CONSTRAINT "FK_f8b9a31a8ab5477c4babdcb8411"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recommendations" DROP CONSTRAINT "FK_f69729f01d4bc616a679b793ac8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recommendation_runs" DROP CONSTRAINT "FK_dbb5052b9dc12456f65426e6dc2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" DROP COLUMN "looking_for"`,
    );
    await queryRunner.query(`DROP INDEX "public"."recommendations_candidate"`);
    await queryRunner.query(`DROP TABLE "recommendations"`);
    await queryRunner.query(`DROP TABLE "recommendation_runs"`);
  }
}
