import { Schema, SchemaFactory } from '@nestjs/mongoose';
import { ConstantVariable } from '../constant-variables/constant-variables.schema';
import { decryptVariables } from '../../crypto/secrets';

/**
 * Schema definition for MaxConstantVariable collection
 * Extends ConstantVariable schema and handles encrypted password variables
 * Uses strict: false to allow flexibility in document structure
 */
@Schema({
  collection: 'maxConstantVariable',
  strict: false,
})
export class MaxConstantVariable extends ConstantVariable {}

const MaxConstantVariableSchema =
  SchemaFactory.createForClass(MaxConstantVariable);

// Passwords are decrypted in the results of queries, with the combination of
// each record: __metadata has to be read with the variables
MaxConstantVariableSchema.post('find', (docs: MaxConstantVariable[]) => {
  for (const doc of docs ?? []) {
    decryptVariables('constant', doc);
  }
});

MaxConstantVariableSchema.post('findOne', (doc: MaxConstantVariable) => {
  decryptVariables('constant', doc);
});

MaxConstantVariableSchema.post('aggregate', (docs: MaxConstantVariable[]) => {
  if (Array.isArray(docs)) {
    for (const doc of docs) {
      decryptVariables('constant', doc);
    }
  }
});

export { MaxConstantVariableSchema };
