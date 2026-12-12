import { IsArray, IsBoolean, IsNotEmpty, IsString } from 'class-validator';
import { VaultConnectionToken } from '../VaultConnection.schema';

export class CreateLDAPConnectionDto {
  _id?: string;

  @IsString()
  @IsNotEmpty()
  system: string;

  @IsBoolean()
  @IsNotEmpty()
  enabled: boolean;

  @IsString()
  @IsNotEmpty()
  bindCredentials: string;

  @IsString()
  @IsNotEmpty()
  bindDN: string;

  @IsString()
  @IsNotEmpty()
  displayAttribute: string;

  @IsString()
  @IsNotEmpty()
  searchBase: string;

  @IsString()
  @IsNotEmpty()
  url: string;

  @IsString()
  @IsNotEmpty()
  usernameAttribute: string;

  @IsArray()
  defaultGroups: string[];
}

export class CreateSCPConnectionDto {
  _id?: string;
  system: string;
  enabled: boolean;
  authType: string;
  username: string;
  key?: string;
  password?: string;
  host: string;
  port?: number;
  hostKey?: string;
  tokens: SCPConnectionItemDto[];
}

class SCPConnectionItemDto {
  path: string;
  template: string; //TODO switch to correct Template Ref

  [x: string]: unknown;
}

export class CreateAWSConnectionDto {
  _id?: string;
  system: string;
  enabled: boolean;
  connections: AWSConnectionItemDto[];
}

class AWSConnectionItemDto {
  region: string;
  // accessKey (default), webIdentity or environment
  authType?: string;
  secretAccessKey: string;
  accessKeyId: string;
  roleArn?: string;
  webIdentityTokenFile?: string;
  roleSessionName?: string;

  [x: string]: unknown;
}

export class CreateAzureConnectionDto {
  _id?: string;
  system: string;
  enabled: boolean;
  tenantId: string;
  clientId: string;
  clientSecret: string;
  vaultName: string;
  url: string;
  connections: AzureConnectionItemDto[];
}

class AzureConnectionItemDto {
  [x: string]: unknown;
}

export class CreateVaultConnectionDto {
  _id: string;
  system: string;
  enabled: boolean;
  useGlobalToken: boolean;
  globalToken?: string;
  url: string;
  tokens: VaultConnectionToken[];
}

export class CreateKubernetesConnectionDto {
  _id: string;
  system: string;
  enabled: boolean;
  token: string;
  url: string;
  namespace: string;
  tokens: KubernetesConnectionItemDto[];
}

class KubernetesConnectionItemDto {
  [x: string]: unknown;
}
