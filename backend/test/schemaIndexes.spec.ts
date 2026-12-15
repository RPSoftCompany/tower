import { Schema } from 'mongoose';
import { addIndex } from '../src/modules/configurations/configurations.service';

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
});
