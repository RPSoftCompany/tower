import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PathPreference } from './path-preferences.schema';
import { BaseConfiguration } from '../base-configurations/base-configurations.schema';
import { ConfigurationModel } from '../configuration-models/configuration-models.schema';
import { Role } from '../roles/roles.schema';
import {
  getHiddenModels,
  MODEL_VIEW_ROLE,
} from '../../helpers/modelRestrictions';
import {
  MAX_PINNED,
  MAX_RECENT,
  PathSegment,
  PreferenceModel,
  samePath,
  statusOf,
} from './pathPreferences';
import { PathKind } from '../configurations/configurationPaths';

type List = 'pinned' | 'recent';

export interface ShownPath {
  kind: PathKind;
  path: PathSegment[];
}

/**
 * Pinned and recent paths, each user's own. Writes are single atomic
 * updates, so the limits hold and a path is listed once.
 */
@Injectable()
export class PathPreferencesService {
  constructor(
    @InjectModel(PathPreference.name)
    private preferenceModel: Model<PathPreference>,
    @InjectModel(BaseConfiguration.name)
    private baseModel: Model<BaseConfiguration>,
    @InjectModel(ConfigurationModel.name)
    private modelModel: Model<ConfigurationModel>,
    @InjectModel(Role.name) private roleModel: Model<Role>,
  ) {}

  private async state(userRoles: string[] | null) {
    const bases: Array<{ name: string }> = await this.baseModel
      .find({}, { name: 1 })
      .sort({ sequenceNumber: 1 })
      .lean();
    const models = (await this.modelModel
      .find({}, { base: 1, name: 1, options: 1, template: 1, restrictions: 1 })
      .lean()) as unknown as PreferenceModel[];
    const hidden =
      userRoles === null
        ? []
        : getHiddenModels(
            await this.roleModel.find({ name: MODEL_VIEW_ROLE }),
            userRoles,
          );
    return { bases, models, hidden };
  }

  private member = (memberId: string) => new Types.ObjectId(memberId);

  /**
   * The paths the user can open now; the others are kept, not shown.
   */
  async find(memberId: string, userRoles: string[], kind?: unknown) {
    if (
      kind !== undefined &&
      !['configuration', 'constants'].includes(`${kind}`)
    ) {
      throw new BadRequestException('kind must be configuration or constants');
    }
    const saved = await this.preferenceModel
      .findOne({ member: this.member(memberId) })
      .lean();
    const { bases, models, hidden } = await this.state(userRoles);
    const shown = (list: List): ShownPath[] =>
      (saved?.[list] ?? [])
        .map((el) => ({
          path: el.path.map(({ base, value }) => ({ base, value })),
          status: statusOf(el.path, bases, models, hidden),
        }))
        .filter(
          (el) =>
            (el.status === 'configuration' || el.status === 'constants') &&
            (kind === undefined || el.status === kind),
        )
        .map((el) => ({ kind: el.status as PathKind, path: el.path }));
    return { pinned: shown('pinned'), recent: shown('recent') };
  }

  // Only a path the user can open now is saved
  private async checked(userRoles: string[], path: PathSegment[]) {
    const { bases, models, hidden } = await this.state(userRoles);
    const status = statusOf(path, bases, models, hidden);
    if (status !== 'configuration' && status !== 'constants') {
      throw new BadRequestException(
        'This path cannot be opened: it does not exist, or you cannot see it.',
      );
    }
  }

  private async ensure(memberId: string) {
    await this.preferenceModel.updateOne(
      { member: this.member(memberId) },
      { $setOnInsert: { pinned: [], recent: [] } },
      { upsert: true },
    );
  }

  async pin(memberId: string, userRoles: string[], path: PathSegment[]) {
    await this.checked(userRoles, path);
    await this.ensure(memberId);
    const result = await this.preferenceModel.updateOne(
      {
        member: this.member(memberId),
        [`pinned.${MAX_PINNED - 1}`]: { $exists: false },
        pinned: { $not: { $elemMatch: { path } } },
      },
      { $push: { pinned: { path, at: new Date() } } },
    );
    if (result.modifiedCount === 0) {
      const saved = await this.preferenceModel
        .findOne({ member: this.member(memberId) })
        .lean();
      if (!saved?.pinned.some((el) => samePath(el.path, path))) {
        throw new BadRequestException(
          `At most ${MAX_PINNED} paths can be pinned. Unpin one first.`,
        );
      }
    }
  }

  async unpin(memberId: string, path: PathSegment[]) {
    await this.preferenceModel.updateOne(
      { member: this.member(memberId) },
      { $pull: { pinned: { path } } },
    );
  }

  /**
   * A path opened: first in the recent ones, listed once, the oldest beyond
   * the limit dropped.
   */
  async visit(memberId: string, userRoles: string[], path: PathSegment[]) {
    await this.checked(userRoles, path);
    await this.ensure(memberId);
    await this.preferenceModel.updateOne(
      { member: this.member(memberId) },
      { $pull: { recent: { path } } },
    );
    await this.preferenceModel.updateOne(
      { member: this.member(memberId) },
      {
        $push: {
          recent: {
            $each: [{ path, at: new Date() }],
            $position: 0,
            $slice: MAX_RECENT,
          },
        },
      },
    );
  }

  /**
   * Removes the paths that can never be opened again: deleted bases or
   * models, or bases changed. Paths the user cannot see now are kept, as
   * permissions may be given back.
   */
  async cleanup(memberId: string) {
    const saved = await this.preferenceModel
      .findOne({ member: this.member(memberId) })
      .lean();
    if (!saved) {
      return { pinned: 0, recent: 0 };
    }
    const { bases, models } = await this.state(null);
    const invalid = (list: List) =>
      saved[list]
        .filter((el) => statusOf(el.path, bases, models, []) === 'invalid')
        .map((el) => el.path);
    const removed = { pinned: invalid('pinned'), recent: invalid('recent') };
    for (const list of ['pinned', 'recent'] as List[]) {
      if (removed[list].length > 0) {
        await this.preferenceModel.updateOne(
          { member: this.member(memberId) },
          { $pull: { [list]: { path: { $in: removed[list] } } } },
        );
      }
    }
    return { pinned: removed.pinned.length, recent: removed.recent.length };
  }
}
