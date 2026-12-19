import { Schema, SchemaFactory } from '@nestjs/mongoose';
import { ConstantVariable } from '../constant-variables/constant-variables.schema';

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

MaxConstantVariableSchema.index({ 'variables.name': 1 });

export { MaxConstantVariableSchema };
