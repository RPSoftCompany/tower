import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export const AWS_AUTH_TYPES = ['accessKey', 'webIdentity', 'environment'];

function usesAccessKey(this: { authType?: string }) {
  return !this.authType || this.authType === 'accessKey';
}

function usesWebIdentity(this: { authType?: string }) {
  return this.authType === 'webIdentity';
}

export type AWSConnectionDocument = HydratedDocument<AWSConnection>;
@Schema({ collection: 'connection' })
export class AWSConnection {
  system: string;

  @Prop({ required: true })
  enabled: boolean;

  @Prop({ required: true })
  region: string;

  // How Tower gets AWS credentials; connections saved before had access keys
  @Prop({ enum: AWS_AUTH_TYPES, default: 'accessKey' })
  authType: string;

  @Prop({ required: usesAccessKey })
  secretAccessKey: string;

  @Prop({ required: usesAccessKey })
  accessKeyId: string;

  // OIDC web identity: the role assumed with the token in the file
  @Prop({ required: usesWebIdentity })
  roleArn: string;

  // Empty: the file named by AWS_WEB_IDENTITY_TOKEN_FILE
  @Prop()
  webIdentityTokenFile: string;

  @Prop()
  roleSessionName: string;

  @Prop({ required: true })
  items: AWSConnectionItem[];
}

@Schema()
export class AWSConnectionItem {
  [x: string]: unknown;
}

export const AWSConnectionSchema = SchemaFactory.createForClass(AWSConnection);
