import { HookContext } from '../../crypto/secrets';
import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { UpdateHookDto } from './dto/update-hook.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ProjectionType, Types } from 'mongoose';
import { Hook, HookDocument, HookObject } from './hooks.schema';
import { Statement } from '../../helpers/clauses';
import { filterTranslator } from '../../helpers/filterTranslator';
import { Liquid } from 'liquidjs';
import { hookRequest } from './hookRequest';
import { AddHookDto } from './dto/add-hook.dto';
import { deliveryErrorOf, isAmbiguousError } from '../connections/delivery';
import {
  hookContextOf,
  mergeHeaders,
  migratedHookObject,
  PAYLOAD_POLICIES,
  payloadOf,
  publicHook,
  publicHookObject,
  requestHeaders,
  secretsOf,
} from './hookSecrets';

@Injectable()
export class HooksService implements OnModuleInit {
  private readonly logger = new Logger(HooksService.name);

  constructor(@InjectModel(Hook.name) private hookModel: Model<HookDocument>) {}

  /**
   * Initializes module-specific configurations by setting up model hooks.
   * The method checks for predefined hooks for various models and their associated methods
   * (e.g., beforeCreate, afterCreate, beforeUpdate, afterUpdate). If the hooks do not already
   * exist in the database, they are created and persisted.
   * Additionally, a debug log is generated to report the completion of the hook setup process.
   *
   * @return {Promise<void>} A promise that resolves when the initialization routine is complete.
   */
  async onModuleInit() {
    const allHooks: Hook[] = [];
    allHooks.push({
      hooks: [],
      method: 'beforeCreate',
      model: 'Configuration',
    });
    allHooks.push({
      hooks: [],
      method: 'afterCreate',
      model: 'Configuration',
    });
    allHooks.push({
      hooks: [],
      method: 'beforeCreate',
      model: 'ConfigurationModel',
    });
    allHooks.push({
      hooks: [],
      method: 'afterCreate',
      model: 'ConfigurationModel',
    });
    allHooks.push({
      hooks: [],
      method: 'beforeUpdate',
      model: 'ConfigurationModel',
    });
    allHooks.push({
      hooks: [],
      method: 'afterUpdate',
      model: 'ConfigurationModel',
    });
    allHooks.push({
      hooks: [],
      method: 'beforeCreate',
      model: 'ConstantVariable',
    });
    allHooks.push({
      hooks: [],
      method: 'afterCreate',
      model: 'ConstantVariable',
    });

    const existingHooks: Hook[] = await this.hookModel.find();

    for (const hook of allHooks) {
      const exists = existingHooks.some((el) => {
        return el.method === hook.method && el.model === hook.model;
      });

      if (!exists) {
        await this.hookModel.create(hook as any);
      }
    }

    await this.migrateHooks();

    this.logger.debug('Hooks check finished');
  }

  /**
   * Hooks saved before 4.0.0 get sensitive, encrypted headers and a payload
   * without sensitive values (see hookSecrets.ts).
   */
  async migrateHooks() {
    const all: any[] = await this.hookModel.collection.find().toArray();
    for (const hook of all) {
      const objects = (hook.hooks ?? []).map((el: any) =>
        migratedHookObject(el, hook._id),
      );
      if (objects.some((el: any) => el)) {
        await this.hookModel.collection.updateOne(
          { _id: hook._id },
          {
            $set: {
              hooks: hook.hooks.map((el: any, i: number) => objects[i] ?? el),
            },
          },
        );
      }
    }
  }

  /**
   * Finds and retrieves an array of hooks based on the provided filter criteria.
   *
   * @param {Statement} [filter] - An optional filter object specifying the query criteria, fields to project, sorting, and pagination.
   * @return {Promise<Array<Hook>>} A promise resolving to an array of hooks matching the filter criteria.
   */
  async find(filter?: Statement): Promise<Array<Hook>> {
    const newFilter = filterTranslator(filter);

    const hooks = await this.hookModel.find(
      newFilter.where,
      newFilter.fields as ProjectionType<any>,
      {
        sort: newFilter.order,
        limit: newFilter.limit,
        skip: newFilter.skip,
      },
    );

    // Values of sensitive headers never leave the backend
    return hooks.map((el) => publicHook(el));
  }

  /**
   * Finds a document by its unique identifier.
   *
   * @param {string} id - The unique identifier of the document to find.
   * @return {Promise<Object|null>} A promise that resolves to the found document or null if no document is found.
   */
  async findById(id: string) {
    const array = await this.find({
      where: {
        _id: new Types.ObjectId(id),
      },
    });

    if (array && array.length > 0) {
      return array[0];
    } else {
      return null;
    }
  }

  /**
   * Counts the number of documents that match the given filter criteria.
   *
   * @param {Statement} [filter] - Optional filter criteria for counting documents. If not provided, all documents are counted.
   * @return {Promise<number>} A promise that resolves with the count of matching documents.
   */
  async count(filter?: Statement) {
    const newFilter = filterTranslator(filter);

    return this.hookModel.countDocuments(newFilter.where);
  }

  /**
   * Updates an existing hook object in the database.
   * Searches for a hook object by its ID, updates its properties with the given data, and saves the changes.
   *
   * @param {string} id - The ID of the parent hook object to update.
   * @param {UpdateHookDto} updateHookDto - The data transfer object containing the updated hook information.
   * @return {Promise<HookObject>} A promise that resolves to the updated hook object if found and updated successfully.
   * @throws {BadRequestException} If the given hook object ID is invalid.
   * @throws {null} If the parent hook object is not found.
   */
  async updateHookObject(
    id: string,
    updateHookDto: UpdateHookDto,
  ): Promise<HookObject> {
    const hook = await this.hookModel.findOne({
      _id: new Types.ObjectId(id),
    });

    if (hook) {
      const index = hook.hooks.findIndex((el) => {
        return el._id === updateHookDto._id;
      });

      if (index >= 0) {
        hook.hooks[index] = this.toSave(
          hook._id,
          updateHookDto,
          hook.hooks[index],
        );
        hook.markModified('hooks');
        await hook.save();
        return publicHookObject(hook.hooks[index]) as HookObject;
      }

      throw new BadRequestException('Invalid hook object id');
    }

    return null;
  }

  /**
   * Adds a hook object to an existing hook model identified by the given ID.
   *
   * @param {string} id - The unique identifier of the hook model to which the hook object should be added.
   * @param {AddHookDto} addHookDto - Data Transfer Object (DTO) containing the details of the hook object to be added.
   * @return {Promise<HookObject>} A promise that resolves to the newly added hook object if successful, or null if the hook model does not exist.
   */
  async addHookObject(id: string, addHookDto: AddHookDto): Promise<HookObject> {
    const hook = await this.hookModel.findOne({
      _id: new Types.ObjectId(id),
    });

    if (hook) {
      const newLength = hook.hooks.push(this.toSave(hook._id, addHookDto));

      await hook.save();

      return publicHookObject(hook.hooks[newLength - 1]) as HookObject;
    }

    return null;
  }

  /**
   * Removes a specific hook object from the hooks array of a given document.
   *
   * @param {string} id - The ID of the document from which the hook object will be removed.
   * @param {string} fk - The ID of the hook object to be removed from the hooks array.
   * @return {Promise<Object|null>} Returns the updated document after removing the hook object, or null if the document was not found.
   */
  async removeHookObject(id: string, fk: string) {
    const hook = await this.hookModel.findOne({
      _id: new Types.ObjectId(id),
    });

    if (hook) {
      hook.hooks = hook.hooks.filter((el) => {
        return el._id !== fk;
      });

      return publicHook(await hook.save());
    }

    return null;
  }

  /**
   * A Hook as saved: sensitive headers encrypted, or kept from the Hook saved
   * before, and a payload policy.
   */
  private toSave(
    hookId: unknown,
    dto: AddHookDto | UpdateHookDto,
    previous?: any,
  ): HookObject {
    if (typeof dto?.url !== 'string' || !dto.url) {
      throw new BadRequestException('url is required');
    }
    const payload = dto.payload ?? previous?.payload ?? 'nonSensitive';
    if (!PAYLOAD_POLICIES.includes(payload)) {
      throw new BadRequestException(
        `payload must be one of ${PAYLOAD_POLICIES.join(', ')}`,
      );
    }

    return {
      _id: dto._id,
      url: dto.url,
      method: dto.method,
      template: dto.template,
      payload,
      headers: mergeHeaders(
        dto.headers,
        hookContextOf(hookId, { _id: dto._id, url: dto.url }),
        previous,
      ),
    } as HookObject;
  }

  /**
   * The Hooks of an event, in calling order, each as a destination of the
   * execution queue: deliveries to the same method and URL keep their order.
   */
  async planHooks(model: string, method: string) {
    const hook: any = await this.hookModel.findOne({ model, method } as any);
    return (hook?.hooks ?? []).map((hookObject: HookObject, index: number) => ({
      // With the Hook it belongs to: its sensitive headers are bound to it
      hookObject: { ...hookObject, hookId: `${hook._id}` },
      result: {
        integration: 'Hook' as const,
        connectionId: `${hookObject._id}`,
        definition: index + 1,
        destination: `${hookObject.method} ${hookObject.url}`,
        destinationKey: JSON.stringify([
          'hook',
          hookObject.method,
          hookObject.url,
        ]),
        outcome: 'pending' as const,
      },
    }));
  }

  /**
   * Calls one Hook with the data of an event. Errors never contain the
   * values of sensitive headers; `ambiguous` says the Hook may have got it.
   */
  async runHook(
    hookObject: HookObject & { hookId: string },
    objectVariables: any,
  ) {
    let body = null;
    try {
      body = await this.bodyOf(hookObject, objectVariables);
    } catch (e) {
      throw new HookError(
        `The request body could not be rendered: ${e.message}`,
        false,
      );
    }
    await this.send(
      hookContextOf(hookObject.hookId, hookObject),
      hookObject,
      body,
    );
  }

  private bodyOf(hookObject: HookObject, objectVariables: any) {
    if (!['POST', 'PUT', 'PATCH'].includes(hookObject.method)) {
      return null;
    }
    const data =
      typeof objectVariables?.toObject === 'function'
        ? objectVariables.toObject()
        : objectVariables;

    // Sensitive values only for Hooks allowed to get them
    return new Liquid().parseAndRender(
      hookObject.template ?? '',
      payloadOf(data, hookObject.payload),
    );
  }

  private async send(context: HookContext, hookObject: HookObject, body: any) {
    let headers: Record<string, string>;
    try {
      headers = requestHeaders(hookObject.headers, context);
    } catch (e) {
      throw new HookError(e.message, false);
    }
    try {
      await hookRequest({
        method: hookObject.method,
        headers,
        data: body,
        url: hookObject.url,
      });
    } catch (e) {
      let message = deliveryErrorOf(e);
      for (const secret of secretsOf(hookObject.headers, context)) {
        message = message.split(secret).join('***');
      }
      throw new HookError(message, isAmbiguousError(e));
    }
  }

  /**
   * Executes the Hooks of an event at once: a failing before Hook rejects
   * it, a failing after Hook is logged. After hooks of configurations run
   * through the execution queue instead (see ExecutionsService).
   */
  async executeHook(method: string, model: string, objectVariables: any) {
    const hook = await this.hookModel.findOne({
      model: model,
      method: method,
    } as any);

    for (const hookObject of hook?.hooks ?? []) {
      let body = null;
      try {
        body = await this.bodyOf(hookObject, objectVariables);
      } catch (e) {
        this.logger.error(
          `Error parsing body for ${model} ${method} hook: ${e.message}`,
        );
      }

      try {
        await this.send(hookContextOf(hook._id, hookObject), hookObject, body);
      } catch (e) {
        if (method.startsWith('after')) {
          this.logger.error(
            `Error executing ${model} ${method} hook: ${e.message}`,
          );
        } else {
          throw new BadRequestException(
            `Error executing ${model} ${method} hook: ${e.message}`,
          );
        }
      }
    }
  }
}

export class HookError extends Error {
  constructor(
    message: string,
    readonly ambiguous: boolean,
  ) {
    super(message);
  }
}
