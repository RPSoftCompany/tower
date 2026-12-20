import type { Snapshot } from '../sso/mappings';
import {
  assertReadable,
  decryptPasswordVariable,
  decryptVariables,
  UnreadableSecretError,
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
  UnauthorizedException,
} from '@nestjs/common';
import { CreateConstantVariableDto } from './dto/create-constant-variable.dto';
import {
  basedOnVersionOf,
  checkBasedOnVersion,
  getHiddenModels,
  MODEL_VIEW_ROLE,
} from '../../helpers/modelRestrictions';
import { InjectModel } from '@nestjs/mongoose';
import { BaseConfiguration } from '../base-configurations/base-configurations.schema';
import { Model, ProjectionType, Types } from 'mongoose';
import { ConfigurationModel } from '../configuration-models/configuration-models.schema';
import { Role } from '../roles/roles.schema';
import {
  ConstantVariable,
  ConstantVariableDocument,
  ConstantVariableObject,
} from './constant-variables.schema';
import { BaseModelStatement, Statement } from '../../helpers/clauses';
import { Configuration } from '../configurations/configuration.schema';
import {
  checkBaseValues,
  constantVariableContract,
  filterTranslator,
  prepareAggregateArray,
} from '../../helpers/filterTranslator';
import { runInBackground } from '../../helpers/backgroundHelper';
import { HooksService } from '../hooks/hooks.service';
import { ConfigurationsModule } from '../configurations/configurations.module';
import { ConnectionsService } from '../connections/connections.service';
import { ExecutionsService } from '../executions/executions.service';
import { MaxConstantVariable } from '../max-constant-variable/max-constant-variable.schema';
import { MaxConstantVariableModule } from '../max-constant-variable/max-constant-variable.module';
import { maxConfiguration } from '../max-configuration/max-configuration.schema';
import { MaxConfigurationModule } from '../max-configuration/max-configuration.module';
import { messageForLog } from '../../helpers/errorForLog';
import {
  markPasswordIndexStale,
  updatePasswordIndex,
} from '../../crypto/passwordIndex';

@Injectable()
export class ConstantVariablesService implements OnModuleInit {
  private readonly logger = new Logger(ConstantVariablesService.name);

  constructor(
    @InjectModel(ConstantVariable.name)
    private constantVariableModel: Model<ConstantVariableDocument>,
    @InjectModel(BaseConfiguration.name)
    private baseConfigurationModel: Model<BaseConfiguration>,
    @InjectModel(Role.name) private rolesModel: Model<Role>,
    @InjectModel(ConfigurationModel.name)
    private configurationModelModel: Model<ConfigurationModel>,
    @InjectModel(Configuration.name)
    private configurationModel: Model<ConfigurationsModule>,
    @InjectModel(MaxConstantVariable.name)
    private maxConstantVariable: Model<MaxConstantVariableModule>,
    @InjectModel(maxConfiguration.name)
    private maxConfigurationModel: Model<MaxConfigurationModule>,
    @Inject(forwardRef(() => ConnectionsService))
    private readonly connectionsService: ConnectionsService,
    @Inject(forwardRef(() => ExecutionsService))
    private readonly executionsService: ExecutionsService,
    private readonly hooksService: HooksService,
  ) {}

  /**
   * Generates a random string based on the specified length and character set.
   *
   * @param {number} length - The desired length of the random string.
   * @param {string} chars - A string containing characters to define the character set.
   *                         Use 'a' for lowercase letters, 'A' for uppercase letters,
   *                         '#' for digits, and '!' for special characters.
   * @return {string} A randomly generated string of the specified length using the given character set.
   */
  randomString(length: number, chars: string) {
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
   * Initializes the module by performing setup processes such as checking,
   * aggregating, and creating/updating the 'maxConstantVariable' collection.
   * If the collection already exists and contains data, no further actions are taken.
   * Otherwise, the method performs calculations and inserts aggregated data.
   *
   * @return {Promise<void>} Resolves when the initialization process completes successfully.
   */
  async onModuleInit() {
    const collections = await this.constantVariableModel.db.listCollections();
    let exists = collections.some((collection) => {
      return collection.name === 'maxConstantVariable';
    });

    if (exists) {
      const count = await this.maxConstantVariable.countDocuments();
      if (count === 0) {
        exists = false;
      }
    }

    if (exists) {
      return;
    }
    // Rebuilt: the password index names records that no longer exist
    markPasswordIndexStale();

    const allBases: BaseConfiguration[] =
      await this.baseConfigurationModel.find();

    const groupId = {};
    const lookupLet = {
      maxVersion: '$maxVersion',
    };
    const lookupExp = [
      {
        $eq: ['$effectiveDate', '$$maxVersion'],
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

    const aggregation = [
      {
        $group: {
          _id: groupId,
          maxVersion: {
            $max: '$effectiveDate',
          },
        },
      },
      {
        $lookup: {
          from: 'constantVariable',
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
          coll: 'maxConstantVariable',
        },
      },
    ];

    await this.constantVariableModel.aggregate(aggregation).exec();

    await this.constantVariableModel.updateMany(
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
  }

  /**
   * Creates a new constant variable based on the provided data and performs required validations and hooks.
   *
   * @param {string[]} userRoles - Array of roles assigned to the user.
   * @param {string} userId - The ID of the user making the request.
   * @param {CreateConstantVariableDto} createConstantVariableDto - Data Transfer Object containing the information to create a constant variable.
   * @return {Promise<ConstantVariable>} A promise that resolves to the newly created constant variable.
   * @throws {UnauthorizedException} If the user lacks appropriate permissions to create or modify the constant variable.
   * @throws {BadRequestException} If the validation of the provided configuration fails or no base models are used.
   */
  async create(
    userRoles: string[],
    userId: string,
    createConstantVariableDto: CreateConstantVariableDto,
    membership?: Snapshot,
  ) {
    // Checked first: the before hook is not called for a change refused here
    const basedOnVersion = basedOnVersionOf(
      createConstantVariableDto.basedOnVersion,
    );
    delete createConstantVariableDto.basedOnVersion;

    // Refuse writes before resolving saved passwords or calling a sensitive
    // beforeCreate Hook. The full save path repeats these checks.
    await this.checkWriteRoles(createConstantVariableDto, userRoles);

    // Resolve only the requested saved password after source and destination
    // access checks. Rules and permitted Hooks get the plaintext as before.
    createConstantVariableDto.variables = await resolvePasswordSources(
      createConstantVariableDto.variables,
      async (id, name) => {
        const record = await this.findById(userRoles, id);
        return decryptPasswordVariable('constant', record, name);
      },
    );

    await this.hooksService.executeHook(
      'beforeCreate',
      'ConstantVariable',
      createConstantVariableDto,
    );

    const allRoles: Array<Role> = await this.rolesModel.find({
      name: /^(configurationModel|constantVariable)\.[^.]+\..+\.(view|modify)$/,
    });

    const allRolesString = [];
    allRoles.forEach((role) => {
      allRolesString.push(role.name);
    });

    const allBases: Array<BaseConfiguration> =
      await this.baseConfigurationModel.find();

    const newConfigurationObject: CreateConstantVariableDto = {
      variables: createConstantVariableDto.variables,
    };

    let numberOfModelsUsed = 0;
    const changeFilter: any = {};

    const __metadata = {};

    for (const base of allBases) {
      if (createConstantVariableDto[base.name]) {
        // The same value for the permissions and for the record
        if (typeof createConstantVariableDto[base.name] !== 'string') {
          throw new BadRequestException('Values of bases must be strings');
        }
        __metadata[base.name] = `${createConstantVariableDto[base.name]}`;

        const modelExists: ConfigurationModel =
          await this.configurationModelModel.findOne({
            base: `${base.name}`,
            name: `${createConstantVariableDto[base.name]}`,
          });

        changeFilter[`__metadata.${base.name}`] = createConstantVariableDto[
          base.name
        ]
          ? createConstantVariableDto[base.name]
          : null;

        if (modelExists) {
          // Validate roles
          let currentRole = `configurationModel.${base.name}.${
            createConstantVariableDto[base.name]
          }`;
          if (allRolesString.includes(`${currentRole}.view`)) {
            if (
              !userRoles.includes('admin') &&
              !userRoles.includes(`${currentRole}.view`)
            ) {
              throw new UnauthorizedException();
            }
          }

          currentRole = `constantVariable.${base.name}.${
            createConstantVariableDto[base.name]
          }`;
          if (allRolesString.includes(`${currentRole}.modify`)) {
            if (
              !userRoles.includes('admin') &&
              !userRoles.includes(`${currentRole}.modify`)
            ) {
              throw new UnauthorizedException();
            }
          }

          let validationOk = false;

          // Validate restrictions
          if (modelExists.restrictions.length > 0) {
            for (const restriction of modelExists.restrictions) {
              let isOk = true;
              for (const key in restriction) {
                if (key !== '__id' && restriction[key]) {
                  if (restriction[key] !== createConstantVariableDto[key]) {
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
              `Constant variable validation failed. Provided configuration violates ${
                createConstantVariableDto[base.name]
              } restrictions`,
            );
          }

          numberOfModelsUsed++;
          newConfigurationObject[base.name] =
            createConstantVariableDto[base.name];
        } else {
          throw new BadRequestException(
            `Invalid base model name: ${base.name}: ${
              createConstantVariableDto[base.name]
            }`,
          );
        }
      } else {
        changeFilter[`__metadata.${base.name}`] = null;
      }
    }

    if (numberOfModelsUsed === 0) {
      throw new BadRequestException('At least one base model has to be used');
    }

    await this.checkAffectedConfigurations(userRoles, changeFilter);

    // Secrets they bring to those configurations must be within the
    // prefixes of the credentials that would read them there
    await this.connectionsService.checkConstantSecretReferences(
      allBases,
      createConstantVariableDto.variables,
      await this.maxConfigurationModel.find(this.scopeOf(changeFilter)),
    );

    createConstantVariableDto.createdBy = userId;
    createConstantVariableDto.__metadata = __metadata;

    // The version check and both writes are one transaction: a save committed
    // meanwhile makes it retry, and the retry finds the newer version
    const session = await this.constantVariableModel.startSession();
    let created: ConstantVariable;
    try {
      created = await session.withTransaction(async (transactionSession) => {
        const previousVariables = (await this.maxConstantVariable.findOne(
          changeFilter,
          null,
          { session: transactionSession },
        )) as unknown as MaxConstantVariable | null;

        const current = previousVariables?.version ?? 0;
        checkBasedOnVersion(basedOnVersion, current);

        // A copy, because saving encrypts the values and a transaction can be retried
        const toSave = {
          ...createConstantVariableDto,
          variables: (createConstantVariableDto.variables ?? []).map((el) => ({
            ...el,
          })),
          version: current + 1,
        };
        const [saved] = await this.constantVariableModel.create([toSave], {
          session: transactionSession,
        });

        // The variables as saved, with the passwords encrypted
        // Stored as it is, with the passwords encrypted (no decrypting hook)
        const latest = await this.maxConstantVariable.findOneAndUpdate(
          changeFilter,
          { $set: { ...toSave, variables: saved.toObject().variables } },
          {
            upsert: true,
            returnDocument: 'after',
            lean: true,
            session: transactionSession,
          },
        );
        await updatePasswordIndex(
          this.maxConstantVariable.db.db,
          'maxConstantVariable',
          latest,
          transactionSession,
        );

        return saved;
      });
    } finally {
      await session.endSession();
    }

    runInBackground(this.logger, async () => {
      if (membership) {
        const current = await this.executionsService.rolesOf(
          userId,
          membership,
        );
        if (
          !current ||
          (!current.includes('admin') &&
            (!current.includes('configuration.view') ||
              !current.includes('constantVariable.modify')))
        )
          throw new UnauthorizedException();
        await this.checkWriteRoles(createConstantVariableDto, current);
      }
      // Persistence stays encrypted; only Hooks configured for sensitive
      // payloads receive an explicitly decrypted copy.
      const saved: any = (created as any).toObject();
      await this.hooksService.executeHook(
        'afterCreate',
        'ConstantVariable',
        saved,
        (data) => {
          const copy = {
            ...data,
            variables: (data.variables ?? []).map((el: any) => ({ ...el })),
          };
          decryptVariables('constant', copy);
          assertReadable(copy.variables);
          return copy;
        },
      );

      // Also the first constant variables of these bases change configurations
      await this.onConstantVariablesChange(userId, changeFilter, membership);
    });

    return created;
  }

  /**
   * Removes a document from the database based on the provided identifier.
   *
   * @param {string} id - The unique identifier of the document to be removed.
   * @return {Promise<void>} A promise that resolves when the document is successfully removed.
   */
  async remove(id: string) {
    await this.constantVariableModel.findOneAndDelete({
      _id: new Types.ObjectId(id),
    });
  }

  /**
   * Retrieves a list of ConstantVariable objects based on the provided user roles and filter criteria.
   *
   * @param {string[]} userRoles - Array of roles assigned to the user. Determines access privileges.
   * @param {Statement} [filter] - Optional filter criteria to narrow down the search results.
   * @return {Promise<Array<ConstantVariable>>} A promise that resolves to an array of ConstantVariable objects.
   */
  async find(
    userRoles: string[],
    filter?: Statement,
  ): Promise<Array<ConstantVariable>> {
    const newFilter = filterTranslator(filter, await this.contract());

    if (userRoles.includes('admin')) {
      return this.constantVariableModel
        .find(
          newFilter.where,
          withCombination(newFilter.fields) as ProjectionType<any>,
          {
            sort: newFilter.order,
            limit: newFilter.limit,
            skip: newFilter.skip,
          },
        )
        .populate('createdBy', ['username', 'type', 'display']);
    } else {
      const match = await this.getRolesMatch(userRoles);

      const aggregation = prepareAggregateArray(
        match.$nor.length > 0 ? match : undefined,
        newFilter,
      );

      if (aggregation.length === 0) {
        return await this.constantVariableModel
          .find()
          .populate('createdBy', ['username', 'type', 'display'])
          .exec();
      } else {
        const all: Configuration[] = await this.constantVariableModel
          .aggregate(aggregation)
          .exec();

        return await this.constantVariableModel.populate(all, {
          path: 'createdBy',
          select: ['username', 'type', 'display'],
        });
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
    decryptVariables('constant', record);

    const bases = await this.baseConfigurationModel
      .find()
      .sort({ sequenceNumber: 1 })
      .exec();
    return variablesFile(
      'constantVariables',
      record,
      bases.map((el) => el.name),
    );
  }

  /**
   * Retrieves a specific record by its unique identifier if it matches the provided user roles.
   *
   * @param {string[]} userRoles - The roles associated with the user that will be used to filter the data.
   * @param {string} id - The unique identifier of the record to retrieve.
   * @return {Promise<ConstantVariable>} The matching record if found, otherwise null.
   */
  async findById(userRoles: string[], id: string): Promise<ConstantVariable> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }

    const value = await this.find(userRoles, {
      where: {
        _id: new Types.ObjectId(id),
      },
    });

    if (value.length > 0) {
      return value[0];
    } else {
      return null;
    }
  }

  /**
   * Fetches constant variables based on the provided user roles, filters, and date criteria,
   * returning the matched data either as the latest or full dataset.
   *
   * @param {string[]} userRoles - Array of user roles to determine role-based access.
   * @param {BaseModelStatement} filter - Filter object to specify the base conditions of the query.
   * @param {Date} date - The date to query up to, filtering by effective date.
   * @param {boolean} [latest] - Optional flag to indicate whether to return only the latest records.
   * @return {Promise<Array<ConstantVariableObject>>} A promise resolving to an array of matched constant variable objects.
   */
  async findByDate(
    userRoles: string[],
    filter: BaseModelStatement,
    date: Date,
    latest?: boolean,
    decryptPasswords = false,
  ) {
    latest = latest !== undefined;
    const allBases: BaseConfiguration[] =
      await this.baseConfigurationModel.find({}, undefined, {
        sort: { sequenceNumber: 1 },
      });
    checkBaseValues(
      filter,
      allBases.map((el) => el.name),
    );

    let queryFilter = [];

    // Validate filter
    const filterKeys = Object.keys(filter);

    for (let i = 0; i < allBases.length; i++) {
      if (!filterKeys.includes(allBases[i].name)) {
        filter[`${allBases[i].name}`] = undefined;
      }
    }

    // add roles
    const rolesMatch = await this.getRolesMatch(userRoles);

    const newFilter: any = {};

    const newWhere: BaseModelStatement[] = [];

    for (let i = 0; i < allBases.length; i++) {
      const obj: BaseModelStatement = {};

      for (let j = 0; j < allBases.length; j++) {
        const baseName = allBases[j].name;

        if (i >= j) {
          obj[baseName] = filter[baseName] ? filter[baseName] : null;
        } else {
          obj[baseName] = null;
        }
      }

      newWhere.push(obj);
    }

    newFilter.where = { $or: newWhere };

    const aggregation = prepareAggregateArray(
      rolesMatch.$nor.length > 0 ? rolesMatch : undefined,
      newFilter,
    );

    queryFilter = [...aggregation];

    queryFilter.push({
      $sort: {
        effectiveDate: -1,
      },
    });

    const match = [];

    for (let i = 0; i < allBases.length - 1; i++) {
      const __filter: any = {};
      if (date) {
        __filter.effectiveDate = { $lte: new Date(date) };
      }
      for (const base of allBases) {
        __filter[`__metadata.${base.name}`] = null;
      }
      match.push(__filter);
      for (let j = 0; j < i + 1; j++) {
        match[i][`__metadata.${allBases[j].name}`] = filter[allBases[j].name];
      }
    }

    const __matchFilter = [];
    for (const row of match) {
      __matchFilter.push({ $and: [row] });
    }

    if (__matchFilter.length > 0) {
      queryFilter.push({
        $match: {
          $or: __matchFilter,
        },
      });
    }

    const __partitionBy = {};
    for (const base of allBases) {
      __partitionBy[base.name] = `$${base.name}`;
    }

    queryFilter.push({
      $setWindowFields: {
        partitionBy: __partitionBy,
        output: {
          maxDate: {
            $max: '$effectiveDate',
            window: {
              documents: ['unbounded', 'unbounded'],
            },
          },
        },
      },
    });

    const __projectFilter: any = {};
    Object.assign(__projectFilter, __partitionBy);
    __projectFilter.variables = 1;
    // Passwords are decrypted with it
    __projectFilter.__metadata = 1;
    __projectFilter.show = { $eq: ['$effectiveDate', '$maxDate'] };
    __projectFilter.effectiveDate = 1;

    queryFilter.push({ $project: __projectFilter });
    queryFilter.push({ $match: { show: true } });

    let output: ConstantVariable[] = [];

    if (latest) {
      output = await this.maxConstantVariable.aggregate(queryFilter).exec();
    } else {
      output = await this.constantVariableModel.aggregate(queryFilter).exec();
    }

    const currentSequence: BaseModelStatement = {};
    for (const base of allBases) {
      currentSequence[base.name] = undefined;
    }

    const allContVariables: Array<ConstantVariableObject> = [];

    for (const base of allBases) {
      currentSequence[base.name] = filter[base.name];

      const found = output.find((el) => {
        for (const validFilter in currentSequence) {
          if (el[validFilter] !== currentSequence[validFilter]) {
            return false;
          }
        }

        return true;
      });

      if (found) {
        for (const variable of found.variables) {
          const index = allContVariables.findIndex((el) => {
            return el.name === variable.name;
          });

          if (index >= 0) {
            const old = allContVariables[index];
            if (!old.forced) {
              allContVariables[index] = variable;
              variable.sourceId = `${(found as any)._id}`;
              // eslint-disable-next-line @typescript-eslint/no-unused-vars
              for (const key in currentSequence) {
                allContVariables[index].sourceBase = base.name;
                allContVariables[index].sourceModel =
                  currentSequence[base.name];
              }
            }
          } else {
            variable.sourceBase = base.name;
            variable.sourceModel = currentSequence[base.name];
            variable.sourceId = `${(found as any)._id}`;
            allContVariables.push(variable);
          }
        }
      }
    }

    if (decryptPasswords) {
      for (const variable of allContVariables) {
        if (variable.type !== 'password' || !variable.sourceId) {
          continue;
        }
        const source = output.find(
          (record: any) => `${record._id}` === variable.sourceId,
        );
        if (!source) {
          throw new UnreadableSecretError(`Password ${variable.name}`);
        }
        decryptPasswordVariable('constant', source, variable.name);
        const sourceVariable = source?.variables?.find(
          (candidate: any) =>
            candidate.type === 'password' && candidate.name === variable.name,
        );
        if (!sourceVariable) {
          throw new UnreadableSecretError(`Password ${variable.name}`);
        }
        variable.value = sourceVariable?.value;
        (variable as any).valueState = (sourceVariable as any)?.valueState;
      }
    }

    return allContVariables;
  }

  // What a filter of constant variables may name: the bases are fields too
  private async contract() {
    const bases = await this.baseConfigurationModel.find({}, { name: 1 });
    return constantVariableContract(bases.map((el) => el.name));
  }

  /**
   * Generates a query condition based on the roles provided by the user.
   *
   * @param {string[]} userRoles - An array of role names associated with the user.
   * @return {Promise<{ $nor: Object[] }>} A promise that resolves to a query object containing a `$nor` condition with roles to exclude.
   */
  private async getRolesMatch(userRoles: string[]) {
    if (userRoles.includes('admin')) {
      return {
        $nor: [],
      };
    }

    const allRoles: Array<Role> = await this.rolesModel.find({
      name: MODEL_VIEW_ROLE,
    });

    const rolesNin: any[] = getHiddenModels(allRoles, userRoles).map(
      ({ base, name }) => ({ [base]: name }),
    );

    return {
      $nor: rolesNin,
    };
  }

  // The configurations constants apply to: those with these values
  private scopeOf(changeFilter: Record<string, unknown>) {
    const scope = {};
    for (const key in changeFilter) {
      if (changeFilter[key]) {
        scope[key.replace(/^__metadata\./, '')] = changeFilter[key];
      }
    }

    return scope;
  }

  /**
   * Refuses constant variables that would change configurations the user is
   * not allowed to see: the whole effective configuration of each must be
   * accessible to the user who changes it. Names of such configurations are
   * not disclosed.
   *
   * Constants of a configuration are set at subsets of its models, so a user
   * who can see every model of a configuration can see its constants too.
   */
  private async checkAffectedConfigurations(
    userRoles: string[],
    changeFilter: Record<string, unknown>,
  ) {
    const hidden = (await this.getRolesMatch(userRoles)).$nor;
    if (hidden.length === 0) {
      return;
    }

    const scope = this.scopeOf(changeFilter);

    // Counted: the decrypting find hooks fail on no result
    const affected = await this.maxConfigurationModel.countDocuments(
      { ...scope, $or: hidden },
      { limit: 1 },
    );

    if (affected > 0) {
      throw new ForbiddenException(
        'These constant variables apply to configurations you are not allowed to access. Nothing was saved.',
      );
    }
  }

  /**
   * Starts the deliveries, Hooks included, of every configuration the saved
   * constant variables apply to.
   */
  private async checkWriteRoles(
    values: CreateConstantVariableDto,
    userRoles: string[],
  ) {
    const writeRoles: Array<Role> = await this.rolesModel.find({
      name: /^(configurationModel|constantVariable)\.[^.]+\..+\.(view|modify)$/,
    });
    for (const base of await this.baseConfigurationModel.find()) {
      const value = values[base.name];
      if (typeof value !== 'string') continue;
      const modelExists = await this.configurationModelModel.findOne({
        base: base.name,
        name: value,
      });
      if (!modelExists) continue;
      const viewRole = `configurationModel.${base.name}.${value}.view`;
      const modifyRole = `constantVariable.${base.name}.${value}.modify`;
      if (
        writeRoles.some((role) => role.name === viewRole) &&
        !userRoles.includes('admin') &&
        !userRoles.includes(viewRole)
      ) {
        throw new UnauthorizedException();
      }
      if (
        writeRoles.some((role) => role.name === modifyRole) &&
        !userRoles.includes('admin') &&
        !userRoles.includes(modifyRole)
      ) {
        throw new UnauthorizedException();
      }
    }
  }
  private async onConstantVariablesChange(
    userId: string,
    bases: BaseModelStatement,
    membership?: Snapshot,
  ) {
    for (const key in bases) {
      if (!bases[key]) {
        delete bases[key];
      }
    }

    const latest: any[] = await this.maxConfigurationModel.find(bases);

    // The saved versions themselves: a record of maxConfiguration can have an
    // _id of its own, which deliveries would not find
    const allBases = await this.baseConfigurationModel.find();
    const all: Configuration[] =
      latest.length === 0
        ? []
        : await this.configurationModel.find({
            $or: latest.map((el) => ({
              ...Object.fromEntries(
                allBases.map(({ name }) => [name, el[name] ?? null]),
              ),
              version: el.version,
            })),
          });

    // Deliveries and afterCreate Hooks of the configurations, recorded and run
    // in order, one save starting them all
    try {
      await this.executionsService.enqueue(
        all,
        'constantVariables',
        userId,
        undefined,
        membership,
      );
    } catch (e) {
      this.logger.error(`Deliveries could not be started: ${messageForLog(e)}`);
    }
  }

  /**
   * Finds and retrieves the latest filtered records based on user roles and an optional filter condition.
   *
   * @param {string[]} userRoles - An array of user roles to determine access and filtering rules.
   * @param {Statement} [filter] - An optional filter condition used to narrow down the data retrieval.
   * @return {Promise<Array>} A promise that resolves to an array of records, populated with the 'createdBy' field.
   */
  async findLatest(userRoles: string[], filter?: Statement) {
    const newFilter = filterTranslator(filter, await this.contract());

    if (userRoles.includes('admin')) {
      return this.maxConstantVariable
        .find(newFilter.where)
        .populate('createdBy', ['username', 'type', 'display']);
    } else {
      const match = await this.getRolesMatch(userRoles);

      const aggregation = prepareAggregateArray(
        match.$nor.length > 0 ? match : undefined,
        newFilter,
      );

      if (aggregation.length === 0) {
        return await this.maxConstantVariable
          .find()
          .populate('createdBy', ['username', 'type', 'display'])
          .exec();
      } else {
        const all: Array<MaxConstantVariable> = await this.maxConstantVariable
          .aggregate(aggregation)
          .exec();

        return await this.maxConstantVariable.populate(all, {
          path: 'createdBy',
          select: ['username', 'type', 'display'],
        });
      }
    }
  }
}
