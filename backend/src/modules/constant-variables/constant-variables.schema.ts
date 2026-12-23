import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes } from 'mongoose';
import { Member } from '../members/member.schema';
import { encryptVariables } from '../../crypto/secrets';
import { BadRequestException } from '@nestjs/common';

export class ConstantVariableObject {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true, type: Object })
  value: string | number | Array<string> | boolean | null | undefined;

  @Prop({
    required: true,
    type: String,
    enum: [
      'string',
      'number',
      'list',
      'text',
      'boolean',
      'password',
      'Vault',
      'AWS SM',
      'AZURE keyVault',
    ],
  })
  type: string;

  @Prop({ required: false })
  valueKey?: string;

  @Prop({ required: true })
  forced: boolean;

  @Prop({ required: true })
  addIfAbsent: boolean;

  sourceBase?: string;
  sourceModel?: string;
  // The record it comes from, to reveal it
  sourceId?: string;
}

export type ConstantVariableDocument = HydratedDocument<ConstantVariable>;
@Schema({ collection: 'constantVariable', strict: false })
export class ConstantVariable {
  @Prop({ default: () => new Date() })
  effectiveDate: Date;

  @Prop({ required: true, type: [Object] })
  variables: ConstantVariableObject[];

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Member' })
  createdBy: Member;

  @Prop({ required: true, index: -1 })
  version: number;

  @Prop({ required: true, type: Object, index: true })
  __metadata: unknown;
}

const ConstantVariableSchema = SchemaFactory.createForClass(ConstantVariable);

ConstantVariableSchema.index({ __metadata: 1, version: 1 }, { unique: true });

ConstantVariableSchema.pre('validate', async function () {
  const allTypes = [
    'string',
    'number',
    'list',
    'text',
    'boolean',
    'password',
    'Vault',
    'AWS SM',
    'AZURE keyVault',
  ];

  encryptVariables('constant', this.__metadata, this.variables);

  this.variables = this.variables.map((variable: ConstantVariableObject) => {
    if (!allTypes.includes(variable.type)) {
      throw new BadRequestException(`Invalid variable type: ${variable.type}`);
    }

    return variable;
  });
});

export { ConstantVariableSchema };
