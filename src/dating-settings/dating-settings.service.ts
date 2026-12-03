import { AgentLifecycle } from '../agents/agent-lifecycle.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, type Repository } from 'typeorm';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { RecommendationQueue } from '../recommendations/recommendation-queue.js';
import { DatingSettingsEntity } from './dating-settings.entity.js';
import type { UpdateDatingSettings } from './dating-settings.schemas.js';

export type DatingSettings = Pick<
  DatingSettingsEntity,
  | 'mode'
  | 'agentOptIn'
  | 'agentConsentAt'
  | 'agentConsentVersion'
  | 'sharedTopics'
  | 'lookingFor'
>;

// Used until the first save. Consent is off unless explicitly stored as on.
const DEFAULTS: DatingSettings = {
  mode: null,
  agentOptIn: false,
  agentConsentAt: null,
  agentConsentVersion: null,
  sharedTopics: [],
  lookingFor: null,
};

const CHECK_VIOLATION = '23514'; // Postgres: a CHECK constraint rejected the row

@Injectable()
export class DatingSettingsService {
  constructor(
    @InjectRepository(DatingSettingsEntity)
    private readonly rows: Repository<DatingSettingsEntity>,
    private readonly recommendations: RecommendationQueue,
    private readonly agents: AgentLifecycle,
  ) {}

  async getMine(userId: string): Promise<DatingSettings> {
    const row = await this.rows.findOneBy({ userId });
    return row ? pick(row) : { ...DEFAULTS };
  }

  async updateMine(
    userId: string,
    changes: UpdateDatingSettings,
  ): Promise<DatingSettings> {
    const { agentConsentVersion, ...fields } = changes;
    const write: Partial<DatingSettingsEntity> = { ...fields };

    if (changes.agentOptIn === true) {
      write.agentConsentAt = new Date(); // the server's clock, not the phone's
      write.agentConsentVersion = agentConsentVersion;
    } else if (changes.agentOptIn === false) {
      write.agentConsentAt = null;
      write.agentConsentVersion = null;
    }

    // Validate the merged result (stored values plus changes) to give a clear error.
    const before = await this.getMine(userId);
    const result = { ...before, ...write };
    if (result.mode === 'agent' && !result.agentOptIn) throw consentRequired();

    try {
      // Upsert only the changed columns in one statement, so racing saves are safe.
      await this.rows.upsert({ userId, ...write }, ['userId']);
    } catch (error) {
      // The CHECK constraint catches what the validation above can't: one request
      // switching to Agent mode while another turns consent off.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === CHECK_VIOLATION
      ) {
        throw consentRequired();
      }
      throw error;
    }
    if (before.mode === 'agent' && result.mode !== 'agent') {
      await this.agents.endAllFor(userId, 'mode_changed');
    }
    if (changes.mode !== undefined || changes.lookingFor !== undefined) {
      await this.recommendations.request(userId);
    }
    return this.getMine(userId);
  }
}

function consentRequired(): AppException {
  return new AppException(
    HttpStatus.CONFLICT,
    ErrorCode.AGENT_CONSENT_REQUIRED,
    'Turn on your agent before choosing Agent mode.',
  );
}

function pick(row: DatingSettingsEntity): DatingSettings {
  return {
    mode: row.mode,
    agentOptIn: row.agentOptIn,
    agentConsentAt: row.agentConsentAt,
    agentConsentVersion: row.agentConsentVersion,
    sharedTopics: row.sharedTopics,
    lookingFor: row.lookingFor,
  };
}
