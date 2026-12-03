import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class RecommendationsRepository {
  constructor(private readonly db: DataSource) {}

  // Replaces the viewer's whole ranking, best first, in one transaction so the feed
  // never reads half of an old and half of a new one.
  async replaceFor(
    viewerId: string,
    ranked: { candidateId: string; reasons: string[] }[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.query('DELETE FROM recommendations WHERE viewer_id = $1', [
        viewerId,
      ]);
      if (!ranked.length) return;
      await tx.query(
        `INSERT INTO recommendations (viewer_id, candidate_id, rank, reasons)
         SELECT $1, (item->>'candidateId')::uuid, ord - 1,
                ARRAY(SELECT jsonb_array_elements_text(item->'reasons'))
           FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS t(item, ord)`,
        [viewerId, JSON.stringify(ranked)],
      );
    });
  }
}
