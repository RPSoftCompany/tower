import { Schema } from 'mongoose';
import {
  addIndex,
  hierarchyIndexDefinitions,
} from '../src/modules/configurations/configurations.service';

describe('Indexes of configurations', () => {
  it('are added once, however often createIndexes runs', () => {
    const schema = new Schema({ version: Number }, { strict: false });

    for (let i = 0; i < 3; i++) {
      addIndex(schema, { '__metadata.Environment': 'ascending' });
      addIndex(schema, { Environment: 1, Application: 1 });
      addIndex(schema, { __metadata: 1, version: 1 }, { unique: true });
    }

    expect(schema.indexes()).toEqual([
      [{ '__metadata.Environment': 1 }, {}],
      [{ Environment: 1, Application: 1 }, {}],
      [{ __metadata: 1, version: 1 }, { unique: true }],
    ]);
  });

  it('are added for keys in another order, which is another index', () => {
    const schema = new Schema({}, { strict: false });
    addIndex(schema, { Environment: 1, Application: 1 });
    addIndex(schema, { Application: 1, Environment: 1 });

    expect(schema.indexes()).toHaveLength(2);
  });

  it('builds current-path and version-ordered history indexes', () => {
    expect(hierarchyIndexDefinitions(['Environment', 'Project'])).toEqual({
      historicalPath: { Environment: 1, Project: 1 },
      latest: { Environment: 1, Project: 1 },
      history: { Environment: 1, Project: 1, version: -1 },
    });
  });

  it('recomputes dynamic hierarchy shapes for base changes and reordering', () => {
    const original = hierarchyIndexDefinitions(['Environment', 'Project']);
    const added = hierarchyIndexDefinitions([
      'Environment',
      'Project',
      'Application',
    ]);
    const removed = hierarchyIndexDefinitions(['Environment']);
    const reordered = hierarchyIndexDefinitions(['Project', 'Environment']);

    expect(Object.keys(original.latest)).toEqual(['Environment', 'Project']);
    expect(Object.keys(original.historicalPath)).toEqual([
      'Environment',
      'Project',
    ]);
    expect(Object.keys(added.latest)).toEqual([
      'Environment',
      'Project',
      'Application',
    ]);
    expect(Object.keys(removed.latest)).toEqual(['Environment']);
    expect(Object.keys(reordered.latest)).toEqual(['Project', 'Environment']);
    // Index definitions do not depend on path values, so empty-string base
    // values and template-dependent model values retain the same index shape.
    expect(reordered.latest.Environment).toBe(1);
  });

  it('keeps generated hierarchy indexes within MongoDB field limits', () => {
    const names = Array.from({ length: 40 }, (_, index) => `Base${index}`);
    const { latest, history } = hierarchyIndexDefinitions(names);
    expect(Object.keys(latest)).toHaveLength(32);
    expect(Object.keys(history)).toHaveLength(32);
    expect(history.version).toBe(-1);
    expect(Object.keys(latest)).toEqual(names.slice(0, 32));
    expect(Object.keys(history)).toEqual([...names.slice(0, 31), 'version']);
  });
});
