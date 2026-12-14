import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes } from 'mongoose';
import { Member } from '../members/member.schema';

export type AuditDocument = HydratedDocument<Audit>;
@Schema({ collection: 'audit' })
export class Audit {
  @Prop({ required: true })
  entity: string;

  @Prop({ required: true })
  url: string;

  @Prop({ required: true })
  method: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Member' })
  userId: Member;

  // The user's name when the request was made; absent before Tower 4.0
  @Prop({ required: false })
  username?: string;

  @Prop({ required: true })
  query: string;

  @Prop({ required: false })
  body?: string;

  @Prop({ required: true })
  status: string;

  @Prop({ required: true, type: Object })
  statusCode: number | string;

  @Prop({
    default: () => new Date(),
    type: Object,
  })
  date?: Date | string;

  @Prop({ required: false })
  errorDescription?: string;

  // Which parts had values removed before saving; absent before Tower 4.0
  @Prop({ required: false, type: Object })
  redaction?: AuditRedaction;
}

export interface AuditRedaction {
  version: number;
  url: boolean;
  query: boolean;
  body: boolean;
  /** For structured errors: a message was left out */
  errorDescription: boolean;
  /** 'structured' when the error was saved as a summary (from version 2) */
  errorFormat?: string;
}

const AuditsSchema = SchemaFactory.createForClass(Audit);

// Newest first, in a stable order; users and entities for filters and lists
AuditsSchema.index({ date: -1, _id: -1 });
AuditsSchema.index({ userId: 1 });
AuditsSchema.index({ entity: 1 });

export { AuditsSchema };
