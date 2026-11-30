import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSwipesAndMatches1795902739193 implements MigrationInterface {
  name = 'CreateSwipesAndMatches1795902739193';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "swipes" ("swiper_id" uuid NOT NULL, "target_id" uuid NOT NULL, "decision" character varying(8) NOT NULL, "decided_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_7cd3f58656332729a4a4d477250" PRIMARY KEY ("swiper_id", "target_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "swipes_target_swiper" ON "swipes"  ("target_id", "swiper_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "matches" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_a_id" uuid NOT NULL, "user_b_id" uuid NOT NULL, "source" character varying(16) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "matches_pair_ordered" CHECK ("user_a_id" < "user_b_id"), CONSTRAINT "PK_8a22c7b2e0828988d51256117f4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "matches_user_b" ON "matches"  ("user_b_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "matches_pair" ON "matches"  ("user_a_id", "user_b_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "swipes" ADD CONSTRAINT "FK_fd8c459dd78c47b0bdcd829929e" FOREIGN KEY ("swiper_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "swipes" ADD CONSTRAINT "FK_61a9c3b00ca987395c84519fea8" FOREIGN KEY ("target_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "matches" ADD CONSTRAINT "FK_0397956d6bf4ab476badea9d512" FOREIGN KEY ("user_a_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "matches" ADD CONSTRAINT "FK_aafb9a58987255601ad58e5a183" FOREIGN KEY ("user_b_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "matches" DROP CONSTRAINT "FK_aafb9a58987255601ad58e5a183"`,
    );
    await queryRunner.query(
      `ALTER TABLE "matches" DROP CONSTRAINT "FK_0397956d6bf4ab476badea9d512"`,
    );
    await queryRunner.query(
      `ALTER TABLE "swipes" DROP CONSTRAINT "FK_61a9c3b00ca987395c84519fea8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "swipes" DROP CONSTRAINT "FK_fd8c459dd78c47b0bdcd829929e"`,
    );
    await queryRunner.query(`DROP INDEX "public"."matches_pair"`);
    await queryRunner.query(`DROP INDEX "public"."matches_user_b"`);
    await queryRunner.query(`DROP TABLE "matches"`);
    await queryRunner.query(`DROP INDEX "public"."swipes_target_swiper"`);
    await queryRunner.query(`DROP TABLE "swipes"`);
  }
}
