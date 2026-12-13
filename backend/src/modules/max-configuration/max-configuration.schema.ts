import { Configuration } from '../configurations/configuration.schema';
import { Schema, SchemaFactory } from '@nestjs/mongoose';
import { decryptVariables } from '../../crypto/secrets';

@Schema({
  collection: 'maxConfiguration',
  strict: false,
})
export class maxConfiguration extends Configuration {}

const MaxConfigurationSchema = SchemaFactory.createForClass(maxConfiguration);

MaxConfigurationSchema.index({ __metadata: 1 });

MaxConfigurationSchema.post('find', (docs: maxConfiguration[]) => {
  for (const doc of docs ?? []) {
    decryptVariables('configuration', doc);
  }
});

MaxConfigurationSchema.post('findOne', (doc: maxConfiguration) => {
  decryptVariables('configuration', doc);
});

MaxConfigurationSchema.post('aggregate', (docs: maxConfiguration[]) => {
  if (Array.isArray(docs)) {
    for (const doc of docs) {
      decryptVariables('configuration', doc);
    }
  }
});

export { MaxConfigurationSchema };
