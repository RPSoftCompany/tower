import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import mongoose from 'mongoose';
import {
  awsClientConfig,
  awsClientOf,
} from '../src/modules/connections/awsCredentials';
import { AWSConnectionSchema } from '../src/modules/connections/AWSConnection.schema';

// Unit test: no database, running backend or AWS needed.
describe('AWS Secrets Manager credentials', () => {
  let folder: string;

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'tower-aws-'));
  });

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('uses the access keys of connections saved before', () => {
    expect(
      awsClientConfig({
        region: 'eu-west-1',
        accessKeyId: 'AKIA1',
        secretAccessKey: 'secret',
      }),
    ).toEqual({
      region: 'eu-west-1',
      credentials: { accessKeyId: 'AKIA1', secretAccessKey: 'secret' },
    });
  });

  it('leaves the credentials to the AWS SDK for the environment', () => {
    expect(
      awsClientConfig({
        region: 'eu-west-1',
        authType: 'environment',
        accessKeyId: 'AKIA1',
        secretAccessKey: 'secret',
      }),
    ).toEqual({ region: 'eu-west-1' });
  });

  it('assumes the role with the OIDC token of the file', async () => {
    const file = join(folder, 'token');
    writeFileSync(file, 'oidc-token');
    const assumer = jest.fn().mockResolvedValue({
      accessKeyId: 'ASIA1',
      secretAccessKey: 'temporary',
      sessionToken: 'session',
    });
    const { credentials } = awsClientConfig(
      {
        region: 'eu-west-1',
        authType: 'webIdentity',
        roleArn: 'arn:aws:iam::123456789012:role/tower',
        webIdentityTokenFile: file,
        accessKeyId: 'AKIA1',
        secretAccessKey: 'secret',
      },
      assumer,
    );
    const result = await (credentials as () => Promise<any>)();
    expect(result).toMatchObject({
      accessKeyId: 'ASIA1',
      sessionToken: 'session',
    });
    expect(assumer).toHaveBeenCalledWith(
      expect.objectContaining({
        RoleArn: 'arn:aws:iam::123456789012:role/tower',
        WebIdentityToken: 'oidc-token',
        RoleSessionName: 'tower',
      }),
    );
  });

  it('fails when the token file is missing', async () => {
    const { credentials } = awsClientConfig(
      {
        region: 'eu-west-1',
        authType: 'webIdentity',
        roleArn: 'arn:aws:iam::123456789012:role/tower',
        webIdentityTokenFile: join(folder, 'missing'),
      },
      jest.fn(),
    );
    await expect((credentials as () => Promise<any>)()).rejects.toThrow(
      /ENOENT/,
    );
  });

  it('keeps a client while the settings stay the same', () => {
    const settings = {
      region: 'eu-west-1',
      authType: 'webIdentity',
      roleArn: 'arn:aws:iam::123456789012:role/tower',
    };
    const client = awsClientOf(settings);
    expect(awsClientOf({ ...settings })).toBe(client);
    expect(
      awsClientOf({ ...settings, roleArn: `${settings.roleArn}2` }),
    ).not.toBe(client);
  });

  it('requires the fields of the chosen method only', () => {
    const Model = mongoose.model('AWSConnectionTest', AWSConnectionSchema);
    const errorsOf = (value: object) =>
      Object.keys(
        new Model({
          enabled: true,
          region: 'eu-west-1',
          items: [],
          ...value,
        }).validateSync()?.errors ?? {},
      ).sort();
    expect(errorsOf({})).toEqual(['accessKeyId', 'secretAccessKey']);
    expect(errorsOf({ authType: 'webIdentity' })).toEqual(['roleArn']);
    expect(errorsOf({ authType: 'environment' })).toEqual([]);
    expect(errorsOf({ authType: 'other' })).toEqual(['authType']);
    expect(new Model({}).authType).toBe('accessKey');
  });
});
