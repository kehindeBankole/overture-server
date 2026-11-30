import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePhotos1795906488539 implements MigrationInterface {
  name = 'CreatePhotos1795906488539';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "photos" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "storage_key" character varying(255) NOT NULL, "position" smallint NOT NULL, "width" smallint NOT NULL, "height" smallint NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "photos_user_position" UNIQUE ("user_id", "position") DEFERRABLE INITIALLY DEFERRED, CONSTRAINT "photos_position_range" CHECK ("position" >= 0 AND "position" < 6), CONSTRAINT "PK_5220c45b8e32d49d767b9b3d725" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "photos" ADD CONSTRAINT "FK_c4404a2ee605249b508c623e68f" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "photos" DROP CONSTRAINT "FK_c4404a2ee605249b508c623e68f"`,
    );
    await queryRunner.query(`DROP TABLE "photos"`);
  }
}
