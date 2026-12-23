import { effective, Snapshot } from '../sso/mappings';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection, Types } from 'mongoose';
import { MembersService } from '../members/members.service';

// Supplied by TowerAuthGuard, never by a request body or a JWT claim.
export interface AdminRequest {
  __userData: { _id: Types.ObjectId };
  __accessToken?: string;
  ip: string;
}

export const REAUTH_WINDOW_MS = 5 * 60 * 1000;

interface Session {
  _id: string;
  userId: Types.ObjectId;
  ttl: number;
  created: Date;
  localReauthenticatedAt?: Date;
  membership?: Snapshot;
  providerId?: string;
}

@Injectable()
export class AdminReauthentication {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly members: MembersService,
  ) {}

  private get sessions() {
    return this.connection.db.collection<Session>('AccessToken');
  }

  private sessionFilter(request: AdminRequest) {
    const userId = request?.__userData?._id;
    const token = request?.__accessToken;
    if (
      !(userId instanceof Types.ObjectId) ||
      typeof token !== 'string' ||
      !token
    ) {
      throw new ForbiddenException();
    }
    return {
      _id: token,
      userId,
      ttl: { $gt: 0 },
      $expr: {
        $gt: [
          {
            $dateAdd: { startDate: '$created', unit: 'second', amount: '$ttl' },
          },
          '$$NOW',
        ],
      },
    };
  }

  // Read the current member and grants, never a caller-supplied role list.
  async requireAdmin(
    request: AdminRequest,
    session?: ClientSession,
    fresh = false,
  ) {
    const filter = this.sessionFilter(request);
    const token = await this.sessions.findOne(
      {
        ...filter,
        ...(fresh
          ? {
              localReauthenticatedAt: { $type: 'date' as const },
              $expr: {
                $and: [
                  filter.$expr,
                  { $lte: ['$localReauthenticatedAt', '$$NOW'] },
                  {
                    $gt: [
                      '$localReauthenticatedAt',
                      { $subtract: ['$$NOW', REAUTH_WINDOW_MS] },
                    ],
                  },
                ],
              },
            }
          : {}),
      },
      { session, projection: { _id: 1, membership: 1, providerId: 1 } },
    );
    if (!token) throw new ForbiddenException();

    const db = this.connection.db;
    const member = await db.collection('member').findOne(
      {
        _id: filter.userId,
        blocked: { $ne: true },
        temporaryBlocked: { $ne: true },
        technicalUser: { $ne: true },
      },
      {
        session,
        projection: { username: 1, type: 1, groups: 1, isAdmin: 1, newUser: 1 },
      },
    );
    if (!member || (fresh && (member.type !== 'local' || member.newUser))) {
      throw new ForbiddenException();
    }
    if (token.providerId) {
      const grants = await effective(
        db,
        member,
        token.membership ?? {
          providerId: token.providerId,
          securityRevision: 0,
        },
        session,
      );
      if (!grants.roles.includes('admin')) throw new ForbiddenException();
    } else if (
      !member.isAdmin &&
      !(await db
        .collection('group')
        .findOne(
          { name: { $in: member.groups ?? [] }, roles: 'admin' },
          { session, projection: { _id: 1 } },
        ))
    )
      throw new ForbiddenException();
    return {
      _id: member._id,
      username: member.username,
      type: member.type,
      newUser: member.newUser,
    };
  }

  // Reuse the normal password verifier, account blocking and IP limiter.
  // Never mint a session or accept an existing SSO cookie as fresh proof.
  async verifyLocal(request: AdminRequest, password: string): Promise<void> {
    const actor = await this.requireAdmin(request);
    if (actor.type !== 'local' || actor.newUser) throw new ForbiddenException();
    const verified = await this.members.login(
      { username: actor.username, password },
      false,
      undefined,
      request.ip,
    );
    if (verified?.type !== 'local' || !actor._id.equals(verified._id)) {
      throw new ForbiddenException();
    }
    const result = await this.sessions.updateOne(this.sessionFilter(request), {
      $currentDate: { localReauthenticatedAt: true },
    });
    if (!result.matchedCount) throw new ForbiddenException();
  }
}
