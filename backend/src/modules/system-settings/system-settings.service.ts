import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { writeAudit } from '../../helpers/auditHelper';
import { Audit } from '../audits/audits.schema';
import { AdminReauthentication, AdminRequest } from './adminReauthentication';
import {
  expectedRevision,
  SCHEMA_VERSION,
  Section,
  sections,
  Sections,
  StoredSection,
} from './sections';

@Injectable()
export class SystemSettingsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Audit.name) private readonly audit: Model<Audit>,
    private readonly authorization: AdminReauthentication,
  ) {}

  private store(section: Section) {
    if (
      typeof section !== 'string' ||
      !Object.prototype.hasOwnProperty.call(sections, section)
    ) {
      throw new BadRequestException();
    }
    return this.connection.db.collection<StoredSection<Section>>(
      'systemSetting',
    );
  }

  private project<K extends Section>(
    section: K,
    record: StoredSection<Section>,
  ) {
    if (
      record._id !== section ||
      record.schemaVersion !== SCHEMA_VERSION ||
      !Number.isSafeInteger(record.revision) ||
      record.revision < 1
    )
      throw new ServiceUnavailableException();
    try {
      return {
        section,
        revision: record.revision,
        schemaVersion: SCHEMA_VERSION,
        value: sections[section](record.value),
      };
    } catch {
      throw new ServiceUnavailableException();
    }
  }

  async read<K extends Section>(request: AdminRequest, section: K) {
    await this.authorization.requireAdmin(request);
    const record = await this.store(section).findOne({ _id: section });
    // Absence means uninitialized. Never infer activation or seed defaults here.
    return record ? this.project(section, record) : null;
  }

  async replace<K extends Section>(
    request: AdminRequest,
    section: K,
    revision: number,
    input: Sections[K],
  ) {
    const store = this.store(section);
    const expected = expectedRevision(revision);
    const value = sections[section](input);
    const session = await this.connection.startSession();
    try {
      return await session.withTransaction(
        async () => {
          const actor = await this.authorization.requireAdmin(
            request,
            session,
            true,
          );
          const previous = await store.findOne({ _id: section }, { session });
          if (previous) this.project(section, previous);
          if ((previous?.revision ?? 0) !== expected)
            throw new ConflictException();
          const record: StoredSection<K> = {
            _id: section,
            schemaVersion: SCHEMA_VERSION,
            revision: expected + 1,
            value,
            updatedBy: actor._id,
            updatedAt: new Date(),
          };
          if (previous) {
            const result = await store.replaceOne(
              {
                _id: section,
                revision: expected,
                schemaVersion: SCHEMA_VERSION,
              },
              record,
              { session },
            );
            if (!result.matchedCount) throw new ConflictException();
          } else {
            try {
              await store.insertOne(record, { session });
            } catch (error) {
              if (error?.code === 11000) throw new ConflictException();
              throw error;
            }
          }
          // Construct a closed event, never pass through the HTTP request.
          await writeAudit(
            this.audit,
            {
              _parsedUrl: { pathname: '/systemSettings/' + section },
              method: 'PUT',
              query: {},
              __userData: actor,
              __auditBody: {
                revision: record.revision,
                fields: Object.keys(value).filter(
                  (key) => previous?.value[key] !== value[key],
                ),
              },
            },
            { status: 'SUCCESS', statusCode: 200 },
            session,
          );
          return this.project(section, record);
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof ForbiddenException
      )
        throw error;
      // Database exceptions may include rejected documents.
      throw new ServiceUnavailableException();
    } finally {
      await session.endSession();
    }
  }
}
