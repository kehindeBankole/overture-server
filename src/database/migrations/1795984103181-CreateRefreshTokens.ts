import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRefreshTokens1795984103181 implements MigrationInterface {
  name = 'CreateRefreshTokens1795984103181';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "refresh_tokens" ("id" character varying(128) NOT NULL, "family_id" character varying(128) NOT NULL, "user_id" character varying(128) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "family_expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "used_at" TIMESTAMP WITH TIME ZONE, "claims" jsonb, CONSTRAINT "PK_7d8bee0204106019488c4c50ffa" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "refresh_tokens_family_expires" ON "refresh_tokens"  ("family_expires_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "refresh_tokens_family" ON "refresh_tokens"  ("family_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "refresh_tokens_user" ON "refresh_tokens"  ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "refresh_token_revoked_families" ("family_id" character varying(128) NOT NULL, "revoked_at" TIMESTAMP WITH TIME ZONE NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_da1636912329cc19baa8307ecdb" PRIMARY KEY ("family_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "revoked_families_expires" ON "refresh_token_revoked_families"  ("expires_at") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."revoked_families_expires"`);
    await queryRunner.query(`DROP TABLE "refresh_token_revoked_families"`);
    await queryRunner.query(`DROP INDEX "public"."refresh_tokens_user"`);
    await queryRunner.query(`DROP INDEX "public"."refresh_tokens_family"`);
    await queryRunner.query(
      `DROP INDEX "public"."refresh_tokens_family_expires"`,
    );
    await queryRunner.query(`DROP TABLE "refresh_tokens"`);
  }
}
