import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Statement } from '../../helpers/clauses';
import {
  AuditPayload,
  errorOf,
  pathOf,
  payloadOf,
  REDACTED,
} from '../../helpers/auditSanitizer';
import { Member } from '../members/member.schema';
import { Audit, AuditDocument, AuditRedaction } from './audits.schema';
import {
  AuditQuery,
  checkLegacyWhere,
  legacyFieldsOf,
  legacyMatchOf,
  legacyPageOf,
  legacySortOf,
  LEGACY_OUTPUT,
  matchOf,
  sortOf,
} from './auditQuery';
import { escapeRegExp } from '../../helpers/regexHelper';
import { auditTtlDays } from '../../helpers/settings';

/** Who made a request, as far as the record tells */
export type AuditUser =
  | { kind: 'anonymous' }
  /** A user id that is not one */
  | { kind: 'unknown' }
  | {
      kind: 'user' | 'deletedUser';
      id: string;
      /** The name, or none for a deleted user whose name was not recorded */
      username?: string;
      /**
       * recorded: the name when the request was made; current: the user's
       * name now, for records saved without one
       */
      usernameSource?: 'recorded' | 'current';
    };

/** A row of the audit log */
export interface AuditEventSummary {
  id: string;
  /** ISO 8601, in UTC, with milliseconds */
  date: string | null;
  method: string;
  entity: string;
  url: string;
  status: string;
  /** null when the record has no HTTP status code */
  statusCode: number | null;
  user: AuditUser;
}

/** An event with what the request contained */
export interface AuditEventDetail extends AuditEventSummary {
  query: AuditPayload;
  body: AuditPayload;
  error: AuditPayload;
  /** The record says which parts had values removed before saving */
  redactionRecorded: boolean;
  /** Values were removed from the path, before saving or now */
  urlRedacted: boolean;
}

/** Values of the filters, without counts */
export interface AuditFacets {
  entities: string[];
  methods: string[];
  /** HTTP codes; unknown when some records have none */
  statusCodes: Array<number | 'unknown'>;
  users: AuditUser[];
}

const SUMMARY_FIELDS = {
  _id: 1,
  date: 1,
  method: 1,
  entity: 1,
  url: 1,
  status: 1,
  statusCode: 1,
  userId: 1,
  username: 1,
  redaction: 1,
};

@Injectable()
export class AuditsService implements OnModuleInit {
  private readonly logger = new Logger(AuditsService.name);

  constructor(
    @InjectModel(Audit.name) private auditModel: Model<AuditDocument>,
    @InjectModel(Member.name) private memberModel: Model<Member>,
  ) {}

  /**
   * Initializes the module by setting up indexing and handling TTL (Time-To-Live) configurations
   * for the audit model schema. Ensures necessary index synchronization and logs the status of the operation.
   *
   * @return {Promise<void>} A promise that resolves when the module initialization is completed.
   */
  async onModuleInit() {
    // Without AUDIT_TTL there is no expiry index, and syncIndexes removes the
    // one an earlier setting created: records are kept indefinitely
    const days = auditTtlDays();
    if (days !== undefined) {
      this.auditModel.schema.index(
        { date: 1 },
        { expireAfterSeconds: Math.round(days * 86400) },
      );
    }
    await this.auditModel.syncIndexes();

    this.logger.debug('Audit ttl check finished');
  }

  //====================================================
  // GET /audits/events, /audits/events/:id, /audits/facets
  //====================================================

  /**
   * A page of events matching the query, the newest first by default, and
   * how many match.
   */
  async events(
    query: AuditQuery,
  ): Promise<{ items: AuditEventSummary[]; total: number }> {
    const usersNamed = query.q
      ? await this.usersMatching({
          $regex: escapeRegExp(query.q),
          $options: 'i',
        })
      : [];
    const match = matchOf(query, usersNamed);

    const pipeline: any[] = [{ $match: match }];

    // Only ordering by user needs the names of users before the page is cut
    if (query.sort === 'user') {
      pipeline.push(...this.withMember(), {
        $addFields: {
          sortUser: {
            $toLower: { $ifNull: ['$username', '$member.username'] },
          },
        },
      });
    }

    pipeline.push(
      { $sort: sortOf(query) },
      { $skip: query.skip },
      { $limit: query.limit },
      { $project: { ...SUMMARY_FIELDS, member: 1 } },
    );

    if (query.sort !== 'user') {
      pipeline.push(...this.withMember());
    }

    const [records, total] = await Promise.all([
      this.auditModel.aggregate(pipeline).exec(),
      this.auditModel.countDocuments(match),
    ]);

    return { items: records.map((el) => this.summaryOf(el)), total };
  }

  /**
   * One event, with what the request contained, without credentials.
   */
  async event(id: string): Promise<AuditEventDetail> {
    if (!/^[0-9a-f]{24}$/i.test(id)) {
      throw new NotFoundException('Audit event not found');
    }

    const [record] = await this.auditModel
      .aggregate([
        { $match: { _id: new Types.ObjectId(id) } },
        ...this.withMember(),
      ])
      .exec();

    if (!record) {
      throw new NotFoundException('Audit event not found');
    }

    const redaction: AuditRedaction | undefined = record.redaction;
    const summary = this.summaryOf(record);

    return {
      ...summary,
      query: payloadOf(record.query, redaction?.query),
      body: payloadOf(record.body, redaction?.body),
      error: errorOf(record.errorDescription, redaction),
      redactionRecorded: !!redaction,
      urlRedacted: !!redaction?.url || summary.url !== record.url,
    };
  }

  /**
   * The entities, methods, codes and users recorded, for filters.
   */
  async facets(): Promise<AuditFacets> {
    const [entities, methods, codes, userIds, anonymous] = await Promise.all([
      this.auditModel.distinct('entity'),
      this.auditModel.distinct('method'),
      this.auditModel.distinct('statusCode'),
      this.auditModel.distinct('userId'),
      this.auditModel.exists({ userId: null }),
    ]);

    const ids = userIds.filter((el) => el instanceof Types.ObjectId);
    const members = await this.memberModel
      .find({ _id: { $in: ids } }, { username: 1 })
      .lean();
    const named = new Map(members.map((el: any) => [`${el._id}`, el.username]));

    const users: AuditUser[] = await Promise.all(
      ids.map(async (id): Promise<AuditUser> => {
        const current = named.get(`${id}`);

        if (current !== undefined) {
          return {
            kind: 'user',
            id: `${id}`,
            username: current,
            usernameSource: 'current',
          };
        }

        // Deleted: the name last recorded with one of its requests
        const last: any = await this.auditModel
          .findOne(
            { userId: id, username: { $type: 'string' } },
            { username: 1 },
          )
          .sort({ date: -1 })
          .lean();

        return last
          ? {
              kind: 'deletedUser',
              id: `${id}`,
              username: last.username,
              usernameSource: 'recorded',
            }
          : { kind: 'deletedUser', id: `${id}` };
      }),
    );

    if (anonymous) {
      users.push({ kind: 'anonymous' });
    }

    const statusCodes = new Set<number | 'unknown'>();

    for (const code of codes) {
      const number = Number(code);
      statusCodes.add(
        Number.isInteger(number) && number >= 100 && number < 600
          ? number
          : 'unknown',
      );
    }

    return {
      entities: entities
        .filter((el): el is string => typeof el === 'string')
        .map((el) => pathOf(el))
        .filter((el, index, all) => all.indexOf(el) === index)
        .sort((a, b) => a.localeCompare(b)),
      methods: methods
        .filter((el): el is string => typeof el === 'string')
        .sort(),
      statusCodes: [...statusCodes].sort((a, b) =>
        a === 'unknown' ? 1 : b === 'unknown' ? -1 : a - b,
      ),
      users: users.sort((a, b) => userSortKey(a).localeCompare(userSortKey(b))),
    };
  }

  //====================================================
  // GET /audits, /audits/count
  //====================================================

  /**
   * Records matching a legacy filter, at most 1000. Only metadata can be
   * matched and ordered by; bodies, query parameters and errors are returned
   * without credentials, as text.
   */
  async find(filter?: Statement): Promise<Array<Record<string, any>>> {
    const match = await this.legacyMatch(filter);
    const sort = legacySortOf(filter?.order);
    const fields = legacyFieldsOf(filter?.fields);
    const { skip, limit } = legacyPageOf(filter);

    const pipeline: any[] = [{ $match: match }];

    if (sort.sortUser) {
      pipeline.push(...this.withMember(), {
        $addFields: {
          sortUser: { $ifNull: ['$username', '$member.username'] },
        },
      });
    }

    pipeline.push({ $sort: sort }, { $skip: skip }, { $limit: limit });

    if (!sort.sortUser) {
      pipeline.push(...this.withMember());
    }

    const records = await this.auditModel.aggregate(pipeline).exec();

    return records.map((record) => {
      const redaction: AuditRedaction | undefined = record.redaction;
      const legacy: Record<string, any> = {
        _id: record._id,
        entity: record.entity,
        url: pathOf(record.url),
        method: record.method,
        query: legacyText(payloadOf(record.query, redaction?.query)) ?? '{}',
        body: legacyText(payloadOf(record.body, redaction?.body)),
        status: record.status,
        statusCode:
          record.statusCode === undefined ? undefined : `${record.statusCode}`,
        errorDescription: legacyText(
          errorOf(record.errorDescription, redaction),
        ),
        date:
          record.date instanceof Date ? record.date.toISOString() : record.date,
        user: record.username ?? record.member?.username,
      };

      return Object.fromEntries(
        (fields ?? LEGACY_OUTPUT)
          .filter((key) => legacy[key] !== undefined)
          .map((key) => [key, legacy[key]]),
      );
    });
  }

  /**
   * How many records match a legacy filter: the same records find returns,
   * without skip and limit.
   */
  async count(filter?: Statement) {
    return this.auditModel.countDocuments(await this.legacyMatch(filter));
  }

  //====================================================
  // Helpers
  //====================================================

  private async legacyMatch(filter?: Statement) {
    if (!filter || typeof filter !== 'object' || filter.where === undefined) {
      return {};
    }

    checkLegacyWhere(filter.where);

    return legacyMatchOf(filter.where, (condition) =>
      this.usersMatching(condition),
    );
  }

  private async usersMatching(condition: any): Promise<Types.ObjectId[]> {
    const members = await this.memberModel
      .find({ username: condition }, { _id: 1 })
      .limit(1000)
      .lean();

    return members.map((el: any) => el._id);
  }

  private withMember() {
    return [
      {
        $lookup: {
          from: 'member',
          localField: 'userId',
          foreignField: '_id',
          pipeline: [{ $project: { username: 1 } }],
          as: 'member',
        },
      },
      { $set: { member: { $first: '$member' } } },
    ];
  }

  private summaryOf(record: any): AuditEventSummary {
    const code = Number(record.statusCode);

    return {
      id: `${record._id}`,
      date:
        record.date instanceof Date && !isNaN(record.date.getTime())
          ? record.date.toISOString()
          : null,
      method: `${record.method ?? ''}`,
      entity: pathOf(`${record.entity ?? ''}`),
      url: pathOf(record.url),
      status: `${record.status ?? ''}`,
      statusCode:
        Number.isInteger(code) && code >= 100 && code < 600 ? code : null,
      user: userOf(record),
    };
  }
}

const userOf = (record: any): AuditUser => {
  if (record.userId === undefined || record.userId === null) {
    return { kind: 'anonymous' };
  }

  if (!(record.userId instanceof Types.ObjectId)) {
    return { kind: 'unknown' };
  }

  const id = `${record.userId}`;
  const kind = record.member ? 'user' : 'deletedUser';

  if (typeof record.username === 'string') {
    return { kind, id, username: record.username, usernameSource: 'recorded' };
  }

  if (record.member) {
    return {
      kind,
      id,
      username: record.member.username,
      usernameSource: 'current',
    };
  }

  return { kind, id };
};

const userSortKey = (user: AuditUser) =>
  user.kind === 'anonymous'
    ? '￿'
    : user.kind === 'unknown'
      ? '￾'
      : `${user.kind === 'deletedUser' ? '�' : ''}${user.username ?? user.id}`.toLowerCase();

// The legacy API returns text
const legacyText = (payload: AuditPayload): string | undefined => {
  switch (payload.state) {
    case 'notRecorded':
      return undefined;
    case 'empty':
      return '{}';
    case 'withheld':
      return REDACTED;
    case 'recorded':
      return payload.format === 'json'
        ? JSON.stringify(JSON.parse(payload.text))
        : payload.text;
  }
};
