import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type {
  DeliveryIntegration,
  DeliveryOutcome,
  DeliveryTrigger,
} from '../connections/delivery';

export type ExecutionDocument = HydratedDocument<Execution>;

/**
 * One delivery of one configuration to one destination: what was started,
 * by whom, and its outcome. Records are the queue of deliveries too: pending
 * ones run in the order of their sequence, per destination. They never hold
 * values of variables, payloads or credentials.
 */
@Schema({ collection: 'execution', versionKey: false })
export class Execution {
  // The save or redelivery that started it, shared by all it started
  @Prop({ required: true, index: true })
  correlationId: string;

  @Prop({ required: true })
  trigger: DeliveryTrigger;

  @Prop({ required: true })
  integration: DeliveryIntegration;

  @Prop({ required: true })
  connectionId: string;

  // Position of the definition in the connection, from 1
  @Prop({ required: true })
  definition: number;

  // Kubernetes: namespace/secret, SCP: host:port:path
  @Prop({ required: true })
  destination: string;

  @Prop({ required: false })
  destinationKey?: string;

  // Order of the deliveries to one destination
  @Prop({ required: false })
  sequence?: number;

  @Prop({ required: true, index: true })
  configurationId: string;

  @Prop({ required: true })
  version: number;

  // The version, and the number of changes of the constant variables that
  // apply to it: <version>.<changes>
  @Prop({ required: false })
  revision?: string;

  // Values of every base of the configuration, null for a base it does not use
  @Prop({ type: Object, required: true })
  bases: Record<string, string | null>;

  @Prop({ required: false })
  userId?: string;
  @Prop({ type: Object, select: false }) membership?: object;

  @Prop({ required: true })
  outcome: DeliveryOutcome;

  @Prop({ required: false })
  error?: string;

  @Prop({ required: true })
  createdAt: Date;

  @Prop({ required: false })
  startedAt?: Date;

  @Prop({ required: false })
  endedAt?: Date;

  // The instance that runs it
  @Prop({ required: false })
  instance?: string;
}

export const ExecutionSchema = SchemaFactory.createForClass(Execution);
ExecutionSchema.index({ destinationKey: 1, outcome: 1, sequence: 1 });
ExecutionSchema.index({ outcome: 1 });
