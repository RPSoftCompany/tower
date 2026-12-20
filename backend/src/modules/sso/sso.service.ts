import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Provider } from './provider';
import { ProvidersService } from './providers.service';
import { saveAudit } from '../../helpers/auditHelper';
import { AccessTokenService } from '../access-token/access-token.service';
import { Audit, AuditDocument } from '../audits/audits.schema';
import { MembersService } from '../members/members.service';

@Injectable()
export class SsoService {
  private readonly logger = new Logger(SsoService.name);

  constructor(
    @InjectModel(Audit.name) private readonly auditModel: Model<AuditDocument>,
    private readonly accessTokenService: AccessTokenService,
    private readonly membersService: MembersService,
    private readonly providers: ProvidersService,
  ) {}

  async createSession(
    p: Provider,
    subject: string,
    username: string,
    ttl: number,
    matched?: string[],
  ) {
    return this.providers.login(p, async (session) => {
      const member = await this.membersService.findOrCreateSsoMember(
        subject,
        username,
        p._id,
        session,
      );
      const snapshot = p.configuration.membership
        ? await this.providers.snapshot(p, member.id, matched, session)
        : { providerId: p._id, securityRevision: p.securityRevision ?? 0 };
      const token = await this.accessTokenService.createAccessToken(
        ttl,
        member.id,
        p._id,
        session,
        snapshot,
      );
      return { token, ttl, userId: member.id as string };
    });
  }

  /**
   * Saves a login to the audit log. The request itself is not saved, it contains
   * codes and tokens.
   *
   * @param {string} provider - 'sso' or a name of an OAuth provider.
   * @param {object} result - ID of the member, or the reason of the failure.
   */
  async audit(
    provider: string,
    result: {
      userId?: string;
      username?: string;
      error?: unknown;
      method?: string;
    },
  ) {
    const pathname =
      provider === 'sso' ? '/sso/callback' : `/sso/${provider}/callback`;

    await saveAudit(
      this.auditModel,
      this.logger,
      {
        _parsedUrl: { pathname },
        method: result.method ?? (provider === 'sso' ? 'POST' : 'GET'),
        query: {},
        body: result.username ? { username: result.username } : undefined,
        // The name is the user's only when signing in succeeded
        __userData: {
          _id: result.userId,
          username: result.userId ? result.username : undefined,
        },
      },
      result.error
        ? { status: 'ERROR', statusCode: 401, error: result.error }
        : { status: 'SUCCESS', statusCode: 302 },
    );
  }
}
