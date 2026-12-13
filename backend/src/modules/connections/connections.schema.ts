import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { LDAP } from './ldapConnection.schema';
import { Vault } from './VaultConnection.schema';
import { SCP } from './ScpConnection.schema';
import { AWSConnection } from './AWSConnection.schema';
import { AzureConnection } from './AzureConnection.schema';
import {
  decryptIfEncrypted,
  decryptPassword,
  encryptIfPlain,
} from '../../helpers/encryptionHelper';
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
const onSave = async function (this: any) {
  const secrets = {
    [LDAP.name]: ['bindCredentials'],
    [Vault.name]: ['globalToken'],
    [SCP.name]: ['key', 'password'],
    [AWSConnection.name]: ['secretAccessKey'],
    [AzureConnection.name]: ['clientSecret'],
    [KubernetesConnection.name]: ['token'],
  };

  for (const name of secrets[this.system] ?? []) {
    if (this[name]) {
      this[name] = encryptIfPlain(this[name]);
    }
  }

  if (this.system === Vault.name && this.tokens) {
    // New objects, Mongoose does not save changes made inside the existing ones
    this.tokens = this.tokens.map((el: any) => ({
      ...el,
      token: el.token ? encryptIfPlain(el.token) : el.token,
    }));
  }
};

ConnectionSchema.pre('save', onSave);
ConnectionSchema.pre('createCollection', onSave);

ConnectionSchema.post('find', function (docs) {
  return (docs as Array<any>).map((el) => {
    if (el.system === 'LDAP' && el.bindCredentials) {
      el.bindCredentials = decryptPassword(el.bindCredentials);
    } else if (el.system === 'Vault') {
      if (el.globalToken) {
        el.globalToken = decryptPassword(el.globalToken);
      }

      if (el.tokens) {
        el.tokens = el.tokens.map((el) => {
          if (el.token) {
            // Old versions did not always encrypt it
            el.token = decryptIfEncrypted(el.token);
          }
          return el;
        });
      }
    } else if (el.system === 'SCP' && (el.key || el.password)) {
      if (el.key) {
        el.key = decryptPassword(el.key);
      }
      if (el.password) {
        el.password = decryptPassword(el.password);
      }
    } else if (el.system === 'AWSConnection' && el.secretAccessKey) {
      el.secretAccessKey = decryptPassword(el.secretAccessKey);
    } else if (el.system === 'AzureConnection' && el.clientSecret) {
      el.clientSecret = decryptPassword(el.clientSecret);
    } else if (el.system === 'KubernetesConnection' && el.token) {
      el.token = decryptPassword(el.token);
    }
  });
});

export { ConnectionSchema };
