import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { LDAP } from './ldapConnection.schema';
import { Vault } from './VaultConnection.schema';
import { SCP } from './ScpConnection.schema';
import { AWSConnection } from './AWSConnection.schema';
import { AzureConnection } from './AzureConnection.schema';
import { KubernetesConnection } from './KubernetesConnection.schema';

export type ConnectionDocument = HydratedDocument<Connection>;
@Schema({ collection: 'connection', discriminatorKey: 'system' })
export class Connection {
  @Prop({
    required: true,
    type: String,
    enum: [
      LDAP.name,
      Vault.name,
      SCP.name,
      AWSConnection.name,
      AzureConnection.name,
      KubernetesConnection.name,
    ],
  })
  system: string;

  // Version of the matching rules of the definitions (see migrateMatching)
  @Prop({ required: false })
  matching?: number;
}

const ConnectionSchema = SchemaFactory.createForClass(Connection);
// Credentials are stored encrypted, bound to the connection and to where it
// sends them (see crypto/secrets.ts). They are encrypted when a request sets
// them and decrypted only where they are used: documents hold the stored form

export { ConnectionSchema };
