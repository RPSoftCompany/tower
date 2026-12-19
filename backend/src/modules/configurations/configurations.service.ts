import {
  decryptPasswordVariable,
  decryptVariables,
  withCombination,
} from '../../crypto/secrets';
import { variablesFile } from '../../crypto/variablesFile';
import { resolvePasswordSources } from '../../crypto/passwordVariables';
import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { CreateConfigurationDto } from './dto/create-configuration.dto';
import {
  basedOnVersionOf,
  checkBasedOnVersion,
  getHiddenModels,
  modelAccessError,
  MODEL_ROLE,
  MODEL_VIEW_ROLE,
} from '../../helpers/modelRestrictions';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ProjectionType, Types } from 'mongoose';
import { Configuration, ConfigurationDocument } from './configuration.schema';
import {
  checkBaseValues,
  configurationContract,
  filterTranslator,
  prepareAggregateArray,
} from '../../helpers/filterTranslator';
import { BaseModelStatement, Statement } from '../../helpers/clauses';
import { Role } from '../roles/roles.schema';
import { BaseConfiguration } from '../base-configurations/base-configurations.schema';
import { ConfigurationModel } from '../configuration-models/configuration-models.schema';
import { PromotionsModule } from '../promotions/promotions.module';
import { Promotion } from '../promotions/promotions.schema';
import {
  escapeRegExp,
  testUserRegExp,
  userRegExp,
} from '../../helpers/regexHelper';
import { HooksService } from '../hooks/hooks.service';
import { ConnectionsService } from '../connections/connections.service';
import { ExecutionsService } from '../executions/executions.service';
import { V1Service } from '../v1/v1.service';
import { maxConfiguration } from '../max-configuration/max-configuration.schema';
import { MaxConfigurationModule } from '../max-configuration/max-configuration.module';
import { MaxConstantVariableModule } from '../max-constant-variable/max-constant-variable.module';
import { MaxConstantVariable } from '../max-constant-variable/max-constant-variable.schema';

import {
  CANDIDATES,
  DEFAULT_RESULTS,
  FoundPath,
  MAX_RESULTS,
  parseQuery,
  PathKind,
  pathOf,
  ranked,
  termsFilter,
} from './configurationPaths';
import { messageForLog } from '../../helpers/errorForLog';
import {
  fingerprint,
  IndexEntry,
  IndexSource,
  markPasswordIndexStale,
  PASSWORD_INDEX,
  passwordSearchAvailable,
  updatePasswordIndex,
} from '../../crypto/passwordIndex';
import { InvalidSecretError } from '../../crypto/envelope';
import { passwordSearchKey } from '../../crypto/keys';
import {
  MAX_SEARCH_LENGTH,
  SEARCH_MATCHES,
  SEARCH_TARGETS,
  VARIABLE_TYPES,
  VariableQuery,
  withoutSearchFields,
} from './variableSearch';

/**
 * Adds an index to a schema unless it has one on the same keys already:
 * createIndexes runs at every start and at every change of the bases, and
 * Mongoose warns about each duplicate definition.
 */
export const addIndex = (
  schema: {
    indexes(): Array<[any, any]>;
    index(fields: any, options?: any): any;
  },
  fields: Record<string, unknown>,
  options?: Record<string, unknown>,
) => {
  // Mongoose stores 'ascending' as 1 and 'descending' as -1
  const direction = (value: unknown) =>
    ({ asc: 1, ascending: 1, desc: -1, descending: -1 })[`${value}`] ?? value;
  const keyOf = (spec: Record<string, unknown>) =>
    JSON.stringify(
      Object.entries(spec).map(([name, value]) => [name, direction(value)]),
    );

  const key = keyOf(fields);
  if (!schema.indexes().some(([existing]) => keyOf(existing) === key)) {
    schema.index(fields, options);
  }
};

/**
 * Build ordered hierarchy indexes while respecting MongoDB's 32-field limit.
 * Deep hierarchies still work: the index covers their leading base fields and
 * MongoDB applies the remaining predicates as residual filters.
 */
export const hierarchyIndexDefinitions = (baseNames: string[]) => {
  const historicalPath: Record<string, number> = {};
  for (const name of baseNames.slice(0, 32)) historicalPath[name] = 1;

  const latest: Record<string, number> = {};
  for (const name of baseNames.slice(0, 32)) latest[name] = 1;

  const history: Record<string, number> = {};
  for (const name of baseNames.slice(0, 31)) history[name] = 1;
  if (baseNames.length > 0) history.version = -1;

  return { historicalPath, latest, history };
};

@Injectable()
export class ConfigurationsService implements OnModuleInit {
  private readonly logger = new Logger(ConfigurationsService.name);

  constructor(
    @InjectModel(Role.name) private rolesModel: Model<Role>,
    @InjectModel(BaseConfiguration.name)
    private baseConfigurationModel: Model<BaseConfiguration>,
    @InjectModel(Configuration.name)
    private configurationModel: Model<ConfigurationDocument>,
    @InjectModel(Promotion.name)
    private promotionModel: Model<PromotionsModule>,
    @InjectModel(ConfigurationModel.name)
    private configurationModelModel: Model<ConfigurationModel>,
    @InjectModel(maxConfiguration.name)
    private maxConfiguration: Model<MaxConfigurationModule>,
    @InjectModel(MaxConstantVariable.name)
    private maxConstantVariable: Model<MaxConstantVariableModule>,
    @Inject(HooksService)
    private readonly hooksService: HooksService,
    @Inject(forwardRef(() => ConnectionsService))
    private readonly connectionsService: ConnectionsService,
    @Inject(forwardRef(() => ExecutionsService))
    private readonly executionsService: ExecutionsService,
    @Inject(forwardRef(() => V1Service))
    private readonly v1Service: V1Service,
  ) {}

  /**
   * Checks that MongoDB is a replica set, creates the collection of the
   * latest versions if it is missing, and the indexes.
   */
  async onModuleInit(): Promise<void> {
    if (
      !(
        this.configurationModel.db as any
      ).client.topology.description.type.startsWith('ReplicaSet')
    ) {
      this.logger.error('================= ERROR ===================');
      this.logger.error(
        'Tower is not compatible with a single node MongoDB deployment',
      );
      this.logger.error('===========================================');

      throw Error(
        'Tower is not compatible with a single node MongoDB deployment',
      );
    }

    await this.createMaxConfigurationsCollection();

    await this.createIndexes();
  }

  /**
   * Generates a random string based on the specified length and character set.
   *
   * @param {number} length - The length of the random string to generate.
   * @param {string} chars - A string specifying the character groups to include.
   *                         Use 'a' for lowercase letters, 'A' for uppercase letters,
   *                         '#' for digits, and '!' for special characters.
   * @return {string} A random string composed of characters from the specified groups.
   */
  randomString(length: number, chars: string): string {
    let mask = '';
    if (chars.indexOf('a') > -1) mask += 'abcdefghijklmnopqrstuvwxyz';
    if (chars.indexOf('A') > -1) mask += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (chars.indexOf('#') > -1) mask += '0123456789';
    if (chars.indexOf('!') > -1) mask += '~`!@#$%^&*()_+-={}[]:";\'<>?,./|\\';
    let result = '';
    for (let i = length; i > 0; --i)
      result += mask[Math.floor(Math.random() * mask.length)];
    return result;
  }

  /**
   * Creates or updates the 'maxConfiguration' collection in the database based on the existing configurations.
   * This method ensures the 'maxConfiguration' collection exists and is populated with documents
   * having the maximum version for each configuration group.
   *
   * Steps performed:
   * 1. Checks if the 'maxConfiguration' collection exists. If it does, verifies that it contains documents.
   * 2. Creates the 'maxConfiguration' collection if it does not exist or is empty.
   * 3. Retrieves all base configurations and constructs grouping criteria based on base configuration names.
   * 4. Updates documents in the main configuration collection by setting metadata.
   * 5. Runs an aggregation pipeline to determine the maximum version of configurations per group
   *    and writes the resulting documents to the 'maxConfiguration' collection.
   *
   * @return {Promise<void>} Returns a promise that resolves once the operation is complete.
   */
  async createMaxConfigurationsCollection(): Promise<void> {
    const collections = await this.maxConfiguration.db.listCollections();
    let exists = collections.some((collection) => {
      return collection.name === 'maxConfiguration';
    });

    if (exists) {
      const count = await this.maxConfiguration.countDocuments();
      if (count === 0) {
        exists = false;
      }
    }

    if (!exists) {
      // Rebuilt: the password index names records that no longer exist
      markPasswordIndexStale();
      const allBases: BaseConfiguration[] =
        await this.baseConfigurationModel.find();

      await this.maxConfiguration.db.createCollection('maxConfiguration');

      if (allBases.length === 0) {
        return;
      }

      const groupId = {};
      const lookupLet = {
        maxVersion: '$maxVersion',
      };
      const lookupExp = [
        {
          $eq: ['$version', '$$maxVersion'],
        },
      ];
      for (const base of allBases) {
        groupId[base.name] = `$${base.name}`;
        const tempRandom = this.randomString(12, 'a');
        lookupLet[tempRandom] = `$_id.${base.name}`;
        lookupExp.push({
          $eq: [`$${base.name}`, `$$${tempRandom}`],
        });
      }

      await this.configurationModel.updateMany(
        { __metadata: null },
        [
          {
            $set: {
              __metadata: groupId,
            },
          },
        ],
        { updatePipeline: true },
      );

      const aggregation = [
        {
          $group: {
            _id: groupId,
            maxVersion: {
              $max: '$version',
            },
          },
        },
        {
          $lookup: {
            from: 'configuration',
            let: lookupLet,
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: lookupExp,
                  },
                },
              },
            ],
            as: 'maxDoc',
          },
        },
        {
          $unwind: {
            path: '$maxDoc',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $replaceRoot: {
            newRoot: '$maxDoc',
          },
        },
        {
          $out: {
            db: this.configurationModel.db.name,
            coll: 'maxConfiguration',
          },
        },
      ];

      await this.configurationModel.aggregate(aggregation).exec();

      await this.configurationModel.updateMany(
        { $expr: { __metadata: null } },
        [
          {
            $set: {
              __metadata: groupId,
            },
          },
        ],
        { updatePipeline: true },
      );
    }
  }

  /**
   * Creates and applies database indexes based on the configurations retrieved from the base configuration model.
   * This method dynamically generates indexes for several schemas based on the properties of each base configuration.
   *
   * @return {Promise<void>} A promise that resolves when all indexes have been created and synchronized successfully.
   */
  async createIndexes(): Promise<void> {
    const allBases: BaseConfiguration[] =
      await this.baseConfigurationModel.find();

    const baseNames: string[] = [];

    for (const base of allBases) {
      const index: any = {};
      index[`__metadata.${base.name}`] = 1;
      baseNames.push(base.name);
      addIndex(this.configurationModel.schema, index);
      addIndex(this.maxConstantVariable.schema, index);
      await this.maxConstantVariable.ensureIndexes(index);
      addIndex(this.maxConfiguration.schema, index);
      await this.maxConfiguration.ensureIndexes(index);
    }

    if (allBases.length > 0) {
      const { historicalPath, latest, history } =
        hierarchyIndexDefinitions(baseNames);
      // Retain the existing path-only index as an additive migration. It
      // remains useful for exact path filters and avoids syncIndexes dropping
      // it while the version-ordered history index is built.
      addIndex(this.configurationModel.schema, historicalPath);
      addIndex(this.maxConfiguration.schema, latest);
      addIndex(this.maxConstantVariable.schema, latest);
      addIndex(this.configurationModel.schema, history);
    }

    // The full hierarchy definitions above are added after the per-base
    // ensureIndexes calls in the loop. Apply them additively now; ensureIndexes
    // does not drop indexes that are no longer in the schema.
    await this.maxConfiguration.ensureIndexes();
    await this.maxConstantVariable.ensureIndexes();

    addIndex(
      this.configurationModel.schema,
      {
        __metadata: 1,
        version: 1,
      },
      {
        unique: true,
      },
    );

    await this.configurationModel.syncIndexes();
  }

  /**
   * Removes a specific index from the schema based on the provided name.
   *
   * @param {string} name - The name of the index to be removed.
   * @return {Promise<void>} A promise that resolves once the index has been removed and the indexes have been updated.
   */
  async removeIndex(name: string): Promise<void> {
    (this.configurationModel.schema as any)._indexes = (
      this.configurationModel.schema as any
    )._indexes.filter((el: Array<any>) => {
      let includes = false;
      for (const index of el) {
        if (Object.keys(index).includes(name)) {
          includes = true;
        }
      }

      return !includes;
    });

    await this.createIndexes();
  }

  /**
   * Creates a new configuration based on the provided details and validates it using various constraints and rules.
   *
   * @param {CreateConfigurationDto} createConfigurationDto - The data transfer object containing configuration details such as variables, draft status, and comments.
   * @param {string[]} userRoles - An array of roles assigned to the current user, used for permissions validation.
   * @param {string} userId - The ID of the user creating the configuration, used for auditing and metadata purposes.
   * @return {Promise<Configuration>} A promise that resolves to the newly created configuration object.
   * @throws {BadRequestException} Throws an exception if the configuration validation fails or required inputs are missing.
   * @throws {UnauthorizedException} Throws an exception if the user lacks proper permissions to perform the operation.
   */
  async create(
    createConfigurationDto: CreateConfigurationDto,
    userRoles: string[],
    userId: string,
  ): Promise<Configuration> {
    // Checked first: the before hook is not called for a change refused here
    const basedOnVersion = basedOnVersionOf(
      createConfigurationDto.basedOnVersion,
    );

    // Refuse writes before resolving any saved password sources or calling a
    // sensitive beforeCreate Hook. The transaction repeats these checks.
    const writeRoles: Array<Role> = await this.rolesModel.find({
      name: MODEL_ROLE,
    });
    for (const base of await this.baseConfigurationModel.find()) {
      const value = createConfigurationDto[base.name];
      if (typeof value !== 'string') continue;
      const modelRole = `configurationModel.${base.name}.${value}`;
      if (
        writeRoles.some((role) => role.name === `${modelRole}.view`) &&
        !userRoles.includes('admin') &&
        !userRoles.includes(`${modelRole}.view`)
      ) {
        throw new UnauthorizedException();
      }
      if (
        writeRoles.some((role) => role.name === `${modelRole}.modify`) &&
        !userRoles.includes('admin') &&
        !userRoles.includes(`${modelRole}.modify`)
      ) {
        throw new ForbiddenException(
          `Not allowed to modify configurations of ${base.name} ${value}`,
        );
      }
    }

    // Resolve only the requested saved password, after source and destination
    // access checks. Rules and permitted Hooks get the plaintext as before.
    createConfigurationDto.variables = await resolvePasswordSources(
      createConfigurationDto.variables,
      async (id, name) => {
        const record = await this.findById(userRoles, id);
        return decryptPasswordVariable('configuration', record, name);
      },
    );

    await this.hooksService.executeHook(
      'beforeCreate',
      'Configuration',
      createConfigurationDto,
    );

    const session = await this.configurationModel.startSession();

    try {
      const out = await session.withTransaction(async (transactionSession) => {
        const allRoles: Array<Role> = await this.rolesModel.find(
          {
            name: MODEL_ROLE,
          },
          null,
          { session: transactionSession },
        );

        const allRolesString = [];
        allRoles.forEach((role) => {
          allRolesString.push(role.name);
        });

        const allBases: Array<BaseConfiguration> =
          await this.baseConfigurationModel.find({}, null, {
            session: transactionSession,
          });

        const newConfigurationObject: CreateConfigurationDto = {
          // A copy, because saving encrypts the values and a transaction can be retried
          variables: createConfigurationDto.variables.map((el) => ({
            ...el,
          })),
          draft: createConfigurationDto.draft
            ? createConfigurationDto.draft
            : false,
        };

        let numberOfModelsUsed = 0;

        const metaData = {};
        const queryObject = {};

        for (const base of allBases) {
          if (createConfigurationDto[base.name]) {
            // The same value for the permissions and for the record
            if (typeof createConfigurationDto[base.name] !== 'string') {
              throw new BadRequestException('Values of bases must be strings');
            }
            const modelExists: ConfigurationModel =
              await this.configurationModelModel.findOne(
                {
                  base: `${base.name}`,
                  name: `${createConfigurationDto[base.name]}`,
                },
                null,
                { session: transactionSession },
              );

            // Validate if a comment is present (if required)
            if (modelExists?.options.forceComment === true) {
              if (!createConfigurationDto.comment) {
                throw new BadRequestException(
                  `Configuration validation failed. No comment provided`,
                );
              }
            }

            metaData[`${base.name}`] = `${createConfigurationDto[base.name]}`;

            if (modelExists) {
              // Validate roles
              const currentRole = `configurationModel.${base.name}.${
                createConfigurationDto[base.name]
              }`;
              if (allRolesString.includes(`${currentRole}.view`)) {
                if (
                  !userRoles.includes('admin') &&
                  !userRoles.includes(`${currentRole}.view`)
                ) {
                  throw new UnauthorizedException();
                }
              }

              // Saving changes the configuration: modify is needed too, where
              // the role exists
              if (
                allRolesString.includes(`${currentRole}.modify`) &&
                !userRoles.includes('admin') &&
                !userRoles.includes(`${currentRole}.modify`)
              ) {
                throw new ForbiddenException(
                  `Not allowed to modify configurations of ${base.name} ${createConfigurationDto[base.name]}`,
                );
              }

              let validationOk = false;

              // Validate restrictions
              if (
                modelExists.restrictions.length > 0 &&
                modelExists.options.hasRestrictions
              ) {
                for (const restriction of modelExists.restrictions) {
                  let isOk = true;
                  for (const key in restriction) {
                    if (key !== '__id' && restriction[key]) {
                      if (restriction[key] !== createConfigurationDto[key]) {
                        isOk = false;
                      }
                    }
                  }

                  if (isOk) {
                    validationOk = true;
                    break;
                  }
                }
              } else {
                validationOk = true;
              }

              if (!validationOk) {
                throw new BadRequestException(
                  `Configuration validation failed. Provided configuration violates ${
                    createConfigurationDto[base.name]
                  } restrictions`,
                );
              }

              if (modelExists.rules) {
                for (const rule of modelExists.rules) {
                  const findRuleVariables =
                    newConfigurationObject.variables.filter((variable) => {
                      if (!rule.targetRegEx) {
                        return variable[rule.targetType] === rule.targetValue;
                      } else {
                        return testUserRegExp(
                          rule.targetValue,
                          variable[rule.targetType],
                        );
                      }
                    });

                  for (const variable of findRuleVariables) {
                    let valid = true;
                    if (!rule.conditionRegEx) {
                      valid =
                        variable[rule.conditionType] === rule.conditionValue;
                    } else {
                      valid = testUserRegExp(
                        rule.conditionValue,
                        variable[rule.conditionType],
                      );
                    }

                    if (!valid) {
                      throw new BadRequestException(
                        `Variable ${variable.name} violates one of ${
                          createConfigurationDto[base.name]
                        } rules: ${rule.error}`,
                      );
                    }
                  }
                }
              }

              numberOfModelsUsed++;
              newConfigurationObject[base.name] =
                createConfigurationDto[base.name];
              queryObject[base.name] = createConfigurationDto[base.name];
            } else {
              throw new BadRequestException(
                `Invalid base model name: ${base.name}: ${
                  createConfigurationDto[base.name]
                }`,
              );
            }
          } else {
            queryObject[base.name] = null;
            newConfigurationObject[base.name] = null;
          }
        }

        if (numberOfModelsUsed === 0) {
          throw new BadRequestException(
            'At least one base model has to be used',
          );
        }

        // Secrets it refers to, also through inherited constants, must be
        // within the prefixes of the credentials that would read them
        await this.connectionsService.checkSecretReferences(
          userRoles,
          allBases,
          newConfigurationObject,
        );

        const max = await this.configurationModel.findOne(
          queryObject,
          { version: true },
          {
            sort: { version: -1 },
            session: transactionSession,
          },
        );

        // Read in the transaction: a save committed meanwhile makes it retry,
        // and the retry finds the newer version
        checkBasedOnVersion(basedOnVersion, max?.version ?? 0);
        newConfigurationObject.version = (max?.version ?? 0) + 1;

        newConfigurationObject.createdBy = userId;
        newConfigurationObject.comment = createConfigurationDto.comment;
        newConfigurationObject.__metadata = metaData;

        const [retValue] = await this.configurationModel.create(
          [newConfigurationObject],
          { session: transactionSession },
        );

        newConfigurationObject.effectiveDate = retValue.effectiveDate;

        // The variables as saved, with the passwords encrypted
        // Stored as it is, with the passwords encrypted (no decrypting hook)
        const latest = await this.maxConfiguration.findOneAndUpdate(
          queryObject,
          {
            $set: {
              ...newConfigurationObject,
              variables: retValue.toObject().variables,
            },
          },
          {
            upsert: true,
            returnDocument: 'after',
            lean: true,
            session: transactionSession,
          },
        );
        await updatePasswordIndex(
          this.maxConfiguration.db.db,
          'maxConfiguration',
          latest,
          transactionSession,
        );

        return { saved: retValue, bases: queryObject };
      });

      // Saved: an error after this must not look like a failed save. The
      // deliveries are recorded and run in the background, in order
      let started: any[];
      try {
        started = await this.executionsService.enqueue(
          [out.saved],
          'configuration',
          userId,
        );
      } catch (e) {
        this.logger.error(
          `Deliveries could not be started: ${messageForLog(e)}`,
        );
      }

      return {
        ...out.saved.toJSON(),
        __delivery: started,
      } as Configuration;
    } finally {
      await session.endSession();
    }
  }

  /**
   * Saved configurations and levels of constant variables whose path matches
   * a query, among those the user can see (see configurationPaths.ts). Only
   * base values, the version, its date and the number of variables are read.
   */
  async findPaths(
    userRoles: string[],
    query: unknown,
    kind: unknown,
    limit: unknown,
  ) {
    if (
      kind !== undefined &&
      !['all', 'configuration', 'constants'].includes(`${kind}`)
    ) {
      throw new BadRequestException(
        'kind must be all, configuration or constants',
      );
    }
    const max = Math.min(
      MAX_RESULTS,
      Math.max(1, Number(limit) || DEFAULT_RESULTS),
    );

    const bases: Array<{ name: string }> = await this.baseConfigurationModel
      .find({}, { name: 1 })
      .sort({ sequenceNumber: 1 })
      .lean();
    const terms = parseQuery(query, bases);
    if (terms.length === 0) {
      return { items: [], more: false };
    }

    const conditions: any[] = termsFilter(terms, bases);
    if (!userRoles.includes('admin')) {
      const allRoles: Array<Role> = await this.rolesModel.find({
        name: MODEL_VIEW_ROLE,
      });
      const hidden = getHiddenModels(allRoles, userRoles).map(
        ({ base, name }) => ({ [base]: name }),
      );
      if (hidden.length > 0) {
        conditions.push({ $nor: hidden });
      }
    }

    const projection: any = {
      version: 1,
      effectiveDate: 1,
      variables: { $size: { $ifNull: ['$variables', []] } },
    };
    for (const base of bases) {
      projection[base.name] = 1;
    }

    const models: any[] = await this.configurationModelModel
      .find({}, { base: 1, name: 1, options: 1, template: 1 })
      .lean();

    const found: FoundPath[] = [];
    let truncated = false;
    const sources: Array<[PathKind, Model<any>]> = [];
    if (kind !== 'constants') {
      sources.push(['configuration', this.maxConfiguration]);
    }
    if (kind !== 'configuration') {
      sources.push(['constants', this.maxConstantVariable]);
    }
    for (const [pathKind, model] of sources) {
      const docs = await model.collection
        .aggregate([
          { $match: { $and: conditions } },
          { $limit: CANDIDATES + 1 },
          { $project: projection },
        ])
        .toArray();
      truncated ||= docs.length > CANDIDATES;
      for (const doc of docs.slice(0, CANDIDATES)) {
        const path = pathOf(doc, pathKind, bases, models);
        if (path) {
          found.push(path);
        }
      }
    }

    const all = ranked(found, terms);
    return { items: all.slice(0, max), more: truncated || all.length > max };
  }

  /**
   * Finds configurations based on user roles and applied filters.
   *
   * @param {string[]} userRoles - An array of roles assigned to the user.
   * @param {Statement} [filter] - An optional filter object to refine the search query.
   * @param {boolean} [populate=true] - Indicates whether to populate certain fields in the results.
   * @return {Promise<Array<Configuration>>} A promise that resolves to an array of resulting configurations.
   */
  async find(
    userRoles: string[],
    filter?: Statement,
    populate?: boolean,
  ): Promise<Array<Configuration>> {
    populate ??= true;

    const newFilter = filterTranslator(filter, await this.contract());

    if (userRoles.includes('admin')) {
      const all = this.configurationModel.find(
        newFilter.where,
        withCombination(newFilter.fields) as ProjectionType<any>,
        {
          sort: newFilter.order,
          limit: newFilter.limit,
          skip: newFilter.skip,
        },
      );

      if (populate) {
        return all
          .populate('createdBy', ['username', 'type', 'display'])
          .lean();
      } else {
        return all.lean();
      }
    } else {
      const allRoles: Array<Role> = await this.rolesModel.find({
        name: MODEL_VIEW_ROLE,
      });

      const rolesNin: any[] = getHiddenModels(allRoles, userRoles).map(
        ({ base, name }) => ({ [base]: name }),
      );

      const match = {
        $nor: rolesNin,
      };

      const aggregation = prepareAggregateArray(
        match.$nor.length > 0 ? match : undefined,
        newFilter,
      );

      if (aggregation.length === 0) {
        if (populate) {
          return await this.configurationModel
            .find()
            .populate('createdBy', ['username', 'type', 'display'])
            .exec();
        } else {
          return await this.configurationModel.find().exec();
        }
      } else {
        const all: Configuration[] = await this.configurationModel
          .aggregate(aggregation)
          .exec();

        if (populate) {
          return await this.configurationModel.populate(all, {
            path: 'createdBy',
            select: ['username', 'type', 'display'],
          });
        } else {
          return all;
        }
      }
    }
  }

  /**
   * Open a complete, authorized configuration read as a MongoDB cursor. This
   * is used by the HTTP collection endpoint so a large response does not need
   * to coexist as a cursor result, a sanitized clone, and a serialized body.
   * The returned iterator keeps the same filter translation, ordering,
   * authorization and creator population as find().
   */
  async findCursor(userRoles: string[], filter?: Statement) {
    const newFilter = filterTranslator(filter, await this.contract());
    let cursor: any;

    if (userRoles.includes('admin')) {
      cursor = this.configurationModel.collection.find(newFilter.where ?? {}, {
        ...(newFilter.fields?.length
          ? { projection: withCombination(newFilter.fields) }
          : {}),
        ...(newFilter.order ? { sort: newFilter.order } : {}),
        ...(newFilter.skip ? { skip: newFilter.skip } : {}),
        ...(newFilter.limit ? { limit: newFilter.limit } : {}),
        batchSize: 64,
      });
    } else {
      const allRoles: Array<Role> = await this.rolesModel.find({
        name: MODEL_VIEW_ROLE,
      });
      const hidden = getHiddenModels(allRoles, userRoles).map(
        ({ base, name }) => ({
          [base]: name,
        }),
      );
      const aggregation = prepareAggregateArray(
        hidden.length > 0 ? { $nor: hidden } : undefined,
        newFilter,
      );

      cursor =
        aggregation.length > 0
          ? this.configurationModel.collection.aggregate(aggregation, {
              cursor: { batchSize: 64 },
            })
          : this.configurationModel.collection.find(newFilter.where ?? {}, {
              ...(newFilter.fields?.length
                ? { projection: withCombination(newFilter.fields) }
                : {}),
              ...(newFilter.order ? { sort: newFilter.order } : {}),
              ...(newFilter.skip ? { skip: newFilter.skip } : {}),
              ...(newFilter.limit ? { limit: newFilter.limit } : {}),
              batchSize: 64,
            });
    }

    const populate = async (documents: any[]) => {
      if (documents.length > 0) {
        await this.configurationModel.populate(documents, {
          path: 'createdBy',
          select: ['username', 'type', 'display'],
        });
      }
    };

    const records = async function* () {
      try {
        while (await cursor.hasNext()) {
          const batch: any[] = [];
          while (batch.length < 64 && (await cursor.hasNext())) {
            batch.push(await cursor.next());
          }
          await populate(batch);
          for (const document of batch) yield document;
        }
      } finally {
        await cursor.close();
      }
    };

    return {
      records: records(),
      close: () => cursor.close(),
    };
  }

  /**
   * Finds the latest configuration information based on user roles, filters, and whether to populate related data.
   *
   * @param {string[]} userRoles - An array of user roles determining the access level of the user.
   * @param {Statement} [filter] - Optional filtering criteria to narrow down the search results.
   * @param {boolean} [populate=true] - Whether to fetch and include related fields (e.g., createdBy details).
   * @return {Promise<Object|null>} A Promise that resolves to the latest configuration object, or null if no matching result is found.
   */
  async findLatest(
    userRoles: string[],
    filter?: Statement,
    populate?: boolean,
  ) {
    populate ??= true;

    const newFilter = filterTranslator(filter, await this.contract());

    if (userRoles.includes('admin')) {
      const all = this.maxConfiguration.findOne(
        newFilter.where,
        withCombination(newFilter.fields),
        {
          sort: newFilter.order,
          limit: newFilter.limit,
          skip: newFilter.skip,
        },
      );

      if (populate) {
        return all.populate('createdBy', ['username', 'type', 'display']);
      } else {
        return all;
      }
    } else {
      const allRoles: Array<Role> = await this.rolesModel.find({
        name: MODEL_VIEW_ROLE,
      });

      const rolesNin: any[] = getHiddenModels(allRoles, userRoles).map(
        ({ base, name }) => ({ [base]: name }),
      );

      const match = {
        $nor: rolesNin,
      };

      const aggregation = prepareAggregateArray(
        match.$nor.length > 0 ? match : undefined,
        newFilter,
      );

      if (aggregation.length === 0) {
        if (populate) {
          return await this.maxConfiguration
            .findOne()
            .populate('createdBy', ['username', 'type', 'display'])
            .exec();
        } else {
          return await this.maxConfiguration.find().exec();
        }
      } else {
        const all: Array<maxConfiguration> = await this.maxConfiguration
          .aggregate(aggregation)
          .exec();

        if (!all || all.length === 0) {
          return null;
        }

        if (populate) {
          return await this.maxConfiguration.populate(all[0], {
            path: 'createdBy',
            select: ['username', 'type', 'display'],
          });
        } else {
          return all[0];
        }
      }
    }
  }

  // What a filter of configurations may name: the bases are fields too
  private async contract() {
    const bases = await this.baseConfigurationModel.find({}, { name: 1 });
    return configurationContract(bases.map((el) => el.name));
  }

  /**
   * Counts the number of documents in the configuration model based on the specified user roles and optional filter criteria.
   * If the user has an "admin" role, the count is unrestricted. Otherwise, permissions are checked against user roles.
   *
   * @param {string[]} userRoles - An array of roles assigned to the user, which determine access restrictions.
   * @param {Statement} [filter] - An optional filter object used to specify search conditions, sorting, limits, and skips.
   * @return {Promise<number>} The total count of documents that match the specified criteria and role restrictions.
   */
  async count(userRoles: string[], filter?: Statement): Promise<number> {
    const newFilter = filterTranslator(filter, await this.contract());

    if (userRoles.includes('admin')) {
      return this.configurationModel.countDocuments(newFilter.where, {
        sort: newFilter.order,
        limit: newFilter.limit,
        skip: newFilter.skip,
      });
    } else {
      const allRoles: Array<Role> = await this.rolesModel.find({
        name: MODEL_VIEW_ROLE,
      });

      const rolesNin: any[] = getHiddenModels(allRoles, userRoles).map(
        ({ base, name }) => ({ [base]: name }),
      );

      const match = {
        $nor: rolesNin,
      };

      const aggregation = prepareAggregateArray(
        match.$nor.length > 0 ? match : undefined,
        newFilter,
      );

      aggregation.push({
        $count: 'count',
      });

      if (aggregation.length === 0) {
        return await this.configurationModel.countDocuments().exec();
      } else {
        const [result] = await this.configurationModel
          .aggregate(aggregation)
          .exec();
        return result?.count ?? 0;
      }
    }
  }

  /**
   * A saved version as a file with the values of its passwords, for export
   * (docs/import-export-4.0.md); null when the user cannot see it.
   */
  async exportFile(userRoles: string[], id: string) {
    const record = await this.findById(userRoles, id);
    if (!record) {
      return null;
    }
    decryptVariables('configuration', record);

    const bases = await this.baseConfigurationModel
      .find()
      .sort({ sequenceNumber: 1 })
      .exec();
    return variablesFile(
      'configuration',
      record,
      bases.map((el) => el.name),
    );
  }

  /**
   * Retrieves a single document by its identifier if it exists.
   *
   * @param {string[]} userRoles - The roles of the user requesting the data, used for authorization purposes.
   * @param {string} id - The unique identifier of the document to find.
   * @return {Promise<Object|null>} A promise that resolves to the found document object if it exists, or null if not found.
   */
  async findById(userRoles: string[], id: string) {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }

    const found = await this.find(userRoles, {
      where: {
        _id: new Types.ObjectId(id),
      },
    });

    if (found.length > 0) {
      return found[0];
    } else {
      return null;
    }
  }

  /**
   * Removes a document from the database by its unique identifier.
   *
   * @param {string} id - The unique identifier of the document to be removed.
   * @return {Promise<Object|null>} A promise that resolves to the deleted document if found and removed, or null if no document was found with the given ID.
   */
  async remove(id: string) {
    return this.configurationModel.findOneAndDelete({
      _id: new Types.ObjectId(id),
    });
    // return this.configurationModel.findByIdAndRemove(id);
  }

  /**
   * Retrieves a configuration by filtering based on effective date and user roles.
   *
   * @param {string[]} userRoles - An array of user roles to determine applicable configurations.
   * @param {BaseModelStatement} filter - The base filter object for constructing the query.
   * @param {Date} date - The reference date to filter the configurations by effective date.
   * @return {Promise<any|null>} A promise that resolves to the processed configuration or null if no configuration matches.
   */
  async findByDate(
    userRoles: string[],
    filter: BaseModelStatement,
    date: Date,
  ) {
    const allBases: Array<BaseConfiguration> =
      await this.baseConfigurationModel.find();

    const tempFilter: any = { ...filter };
    tempFilter['effectiveDate'] = { $lt: date };

    const newFilter = {
      where: tempFilter,
      order: 'version DESC',
      limit: 1,
    };

    const config = await this.find(userRoles, newFilter, true);

    if (config.length > 0) {
      return await this.v1Service.incorporateConstantVariables(
        userRoles,
        allBases,
        config[0],
        date,
      );
    } else {
      return null;
    }
  }

  /**
   * Promotes a specific configuration by setting its promoted status to true.
   *
   * @param {string} id - The unique identifier of the configuration to be promoted.
   * @param {string[]} userRoles - The roles of the user performing the operation, used to verify access permissions.
   * @return {Promise<void>} Resolves when the configuration is successfully promoted, or does nothing if not found.
   */
  async promoteConfiguration(id: string, userRoles: string[]) {
    const configuration = await this.findById(userRoles, id);
    if (configuration) {
      // As saving it: modify permissions of every value it belongs to
      const modelRoles: Array<Role> = await this.rolesModel.find({
        name: MODEL_ROLE,
      });
      const error = modelAccessError(
        modelRoles.map((el) => el.name),
        userRoles,
        (configuration as any).__metadata,
        true,
      );
      if (error) {
        throw new ForbiddenException(error);
      }

      await this.configurationModel.updateOne(
        { _id: new Types.ObjectId(id) },
        {
          promoted: true,
        },
      );
    }
  }

  /**
   * Finds promotion candidates based on the provided filter and user roles.
   *
   * @param {BaseModelStatement} filter - The filter criteria used to identify potential promotion candidates.
   * @param {string[]} userRoles - An array of user roles that will determine access permissions and applicable configurations.
   * @return {Promise<Configuration[]>} A promise that resolves to an array of configurations that match the criteria for promotion candidates.
   */
  async findPromotionCandidates(
    filter: BaseModelStatement,
    userRoles: string[],
  ) {
    const allBases: Array<BaseConfiguration> =
      await this.baseConfigurationModel.find();
    checkBaseValues(
      filter,
      allBases.map((el) => el.name),
    );

    let whereFilter: any = { $or: [] };

    // Validate filter
    const filterKeys = Object.keys(filter);

    for (let i = 0; i < allBases.length; i++) {
      if (!filterKeys.includes(allBases[i].name)) {
        filter[`${allBases[i].name}`] = undefined;
      } else {
        whereFilter.$or.push({
          base: allBases[i].name,
          toModels: filter[allBases[i].name],
        });
      }
    }

    const candidates: Promotion[] = await this.promotionModel.aggregate([
      {
        $match: {
          $or: whereFilter['$or'],
        },
      },
    ]);

    if (candidates.length === 0) {
      return [];
    }

    whereFilter = { $or: [] };

    for (const cand of candidates) {
      const base = cand.base;
      const value = cand.fromModel;
      const newFilter: any = {};
      for (const key in filter) {
        if (key !== base) {
          newFilter[key] = filter[key];
        }
      }

      newFilter[base] = value;
      newFilter['promoted'] = true;

      whereFilter.$or.push(newFilter);
    }

    const allRoles: Array<Role> = await this.rolesModel.find({
      name: MODEL_VIEW_ROLE,
    });

    const rolesNin: any[] = getHiddenModels(allRoles, userRoles).map(
      ({ base, name }) => ({ [base]: name }),
    );

    const match = {
      $nor: rolesNin,
    };

    const aggregation = prepareAggregateArray(
      match.$nor.length > 0 ? match : undefined,
      { where: whereFilter },
    );

    aggregation.push({
      $sort: {
        version: 1,
      },
    });

    const all: Configuration[] =
      await this.configurationModel.aggregate(aggregation);

    return all;
  }

  /**
   * Finds variables based on user roles, search criteria, and specific conditions.
   *
   * @param {string[]} userRoles - Array of roles assigned to the user, used to filter accessible data.
   * @param {string} searchText - The text to search for within the variables, either in their values or names.
   * @param {boolean} valueOrName - A boolean indicating whether to search in the variable's value (true) or name (false).
   * @param {boolean} isRegex - A boolean indicating whether the searchText should be interpreted as a regular expression.
   * @return {Promise<{variables: any[], constantVariables: any[]}>} An object containing two arrays: `variables` with configuration variables and `constantVariables` with constant variables matching the search criteria.
   */
  /**
   * Variables of the latest versions of configurations and constant variables
   * whose name, value or type match (docs/find-variable.md). Values of
   * passwords are never searched here, and results never carry them.
   */
  async findVariable(userRoles: string[], query: VariableQuery) {
    const { target, match, text } = query;
    if (!SEARCH_TARGETS.includes(target)) {
      throw new BadRequestException('Unknown search target');
    }
    if (!SEARCH_MATCHES.includes(match)) {
      throw new BadRequestException('Unknown matching mode');
    }
    if (typeof text !== 'string' || text === '') {
      throw new BadRequestException('Enter what to search for');
    }
    if (text.length > MAX_SEARCH_LENGTH) {
      throw new BadRequestException('The search text is too long');
    }

    if (target === 'type') {
      if (!VARIABLE_TYPES.includes(text)) {
        throw new BadRequestException('Unknown variable type');
      }
      return this.searchLatest(
        userRoles,
        query.scope,
        () => ({
          $eq: ['$$variable.type', text],
        }),
        () => ({ variables: { $elemMatch: { type: text } } }),
      );
    }

    const matches = (field: string) =>
      match === 'exact'
        ? { $eq: [`$$variable.${field}`, text] }
        : {
            $regexMatch: {
              input: `$$variable.${field}`,
              regex: userRegExp(match === 'regex' ? text : escapeRegExp(text)),
              options: 'i',
            },
          };

    if (target === 'name') {
      const regexp =
        match === 'exact'
          ? undefined
          : userRegExp(match === 'regex' ? text : escapeRegExp(text), 'i');
      return this.searchLatest(
        userRoles,
        query.scope,
        () => matches('name'),
        () => ({
          variables: {
            $elemMatch: {
              name: match === 'exact' ? text : regexp,
            },
          },
        }),
      );
    }

    // Keep conversion inside the candidate variable's predicate. Name/type
    // searches must not stringify values, and this retains the UI's list
    // representation (comma-joined) for value searches.
    const stringValue = {
      $cond: {
        if: { $isArray: '$$variable.value' },
        then: {
          $reduce: {
            input: '$$variable.value',
            initialValue: null,
            in: {
              $cond: {
                if: { $eq: ['$$value', null] },
                then: {
                  $convert: {
                    input: '$$this',
                    to: 'string',
                    onError: '',
                    onNull: '',
                  },
                },
                else: {
                  $concat: [
                    '$$value',
                    ',',
                    {
                      $convert: {
                        input: '$$this',
                        to: 'string',
                        onError: '',
                        onNull: '',
                      },
                    },
                  ],
                },
              },
            },
          },
        },
        else: {
          $convert: {
            input: '$$variable.value',
            to: 'string',
            onError: '',
            onNull: '',
          },
        },
      },
    };

    return this.searchLatest(userRoles, query.scope, () =>
      // Passwords are encrypted: never compared with what was typed.
      // $let keeps conversion coupled to this same variable definition.
      ({
        $cond: {
          if: { $eq: ['$$variable.type', 'password'] },
          then: false,
          else: {
            $let: {
              vars: { stringVariable: stringValue },
              in:
                match === 'exact'
                  ? { $eq: ['$$stringVariable', text] }
                  : {
                      $regexMatch: {
                        input: '$$stringVariable',
                        regex: userRegExp(
                          match === 'regex' ? text : escapeRegExp(text),
                        ),
                        options: 'i',
                      },
                    },
            },
          },
        },
      }),
    );
  }

  /**
   * Password variables of the latest versions whose value is exactly this
   * one, found by their fingerprints in the password index without
   * decrypting anything (docs/cryptography-4.0.md, section 7.3).
   */
  async findPassword(userRoles: string[], password: unknown, scope: unknown) {
    if (typeof password !== 'string' || password === '') {
      throw new BadRequestException('Enter the password to find');
    }
    const key = passwordSearchKey();
    let print: string;
    try {
      print = fingerprint(key, password);
    } catch (e) {
      if (e instanceof InvalidSecretError) {
        throw new BadRequestException(
          'The password contains characters that cannot be stored',
        );
      }
      throw e;
    }

    const db = this.maxConfiguration.db.db;
    if (!(await passwordSearchAvailable(db, key))) {
      throw new ServiceUnavailableException(
        'Passwords cannot be searched until an administrator rebuilds the password index',
      );
    }

    const found: Record<IndexSource, string[]> = {
      maxConfiguration: [],
      maxConstantVariable: [],
    };
    const entries = await db
      .collection<IndexEntry>(PASSWORD_INDEX)
      .find({ fingerprint: print, keyId: key.id })
      .toArray();
    for (const entry of entries) {
      // An id has 24 characters: no separator needed
      found[entry.source]?.push(`${entry.record}${entry.name}`);
    }

    const indexedNames: Record<IndexSource, string[]> = {
      maxConfiguration: [],
      maxConstantVariable: [],
    };
    for (const entry of entries) {
      indexedNames[entry.source]?.push(entry.name);
    }

    return this.searchLatest(
      userRoles,
      scope,
      (source) => ({
        $and: [
          { $eq: ['$$variable.type', 'password'] },
          {
            $in: [
              { $concat: [{ $toString: '$_id' }, '$$variable.name'] },
              found[source],
            ],
          },
        ],
      }),
      (source) => ({
        variables: {
          $elemMatch: {
            type: 'password',
            name: { $in: indexedNames[source] },
          },
        },
      }),
    );
  }

  /**
   * The values of a search scope: bases of the path, each with a value or
   * null for an empty one. Bases that do not apply to the path (templates)
   * are left out by the page.
   */
  private scopeOf(scope: unknown, allBases: BaseConfiguration[]) {
    if (scope === undefined || scope === null || scope === '') {
      return {};
    }
    let parsed = scope;
    if (typeof scope === 'string') {
      try {
        parsed = JSON.parse(scope);
      } catch {
        throw new BadRequestException('Invalid search scope');
      }
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new BadRequestException('Invalid search scope');
    }
    const names = new Set(allBases.map((el) => el.name));
    const result: Record<string, string | null> = {};
    for (const [base, value] of Object.entries(parsed)) {
      if (
        !names.has(base) ||
        (value !== null && (typeof value !== 'string' || value === ''))
      ) {
        throw new BadRequestException('Invalid search scope');
      }
      result[base] = value;
    }
    return result;
  }

  /**
   * Latest versions of configurations and of constant variables, in the
   * scope and visible to the user, each with its variables that match.
   */
  private async searchLatest(
    userRoles: string[],
    scope: unknown,
    condOf: (source: IndexSource) => object,
    prefilterOf?: (source: IndexSource) => object,
  ) {
    const allBases: BaseConfiguration[] =
      await this.baseConfigurationModel.find();
    // Definitions at the path or below it: a constant of a level above has
    // no value where the path has one
    const inScope = this.scopeOf(scope, allBases);

    const addFields = {};
    for (const base of allBases) {
      addFields[base.name] = `$__metadata.${base.name}`;
    }

    let hidden: any[] = [];
    if (!userRoles.includes('admin')) {
      const allRoles: Array<Role> = await this.rolesModel.find({
        name: MODEL_VIEW_ROLE,
      });
      hidden = getHiddenModels(allRoles, userRoles).map(({ base, name }) => ({
        [base]: name,
      }));
    }

    const pipelineOf = (source: IndexSource): any[] => [
      {
        $match: {
          ...inScope,
          ...(hidden.length > 0 ? { $nor: hidden } : {}),
        },
      },
      ...(prefilterOf ? [{ $match: prefilterOf(source) }] : []),
      {
        $project: {
          __metadata: '$__metadata',
          variables: {
            $filter: {
              input: '$variables',
              as: 'variable',
              cond: condOf(source),
            },
          },
        },
      },
      { $match: { $expr: { $gt: [{ $size: '$variables' }, 0] } } },
      { $addFields: addFields },
    ];

    const [configurations, constants] = await Promise.all([
      this.maxConfiguration.aggregate(pipelineOf('maxConfiguration')).exec(),
      this.maxConstantVariable
        .aggregate(pipelineOf('maxConstantVariable'))
        .exec(),
    ]);

    return {
      variables: configurations.map(withoutSearchFields),
      constantVariables: constants.map(withoutSearchFields),
    };
  }
}
