import { authenticate } from 'ldap-authentication';
jest.mock('ldap-authentication', () => ({ authenticate: jest.fn() }));
import * as passwords from '../src/crypto/passwords';
import { MembersService } from '../src/modules/members/members.service';

// Unit test: no database or running backend needed.
function serviceFor(member: any) {
  const memberModel = {
    findOne: () => ({ exec: async () => member }),
    updateOne: jest.fn(),
  };
  const connectionsModel = { find: async () => [] };
  const accessTokenService = { createAccessToken: async () => 'token' };

  return new MembersService(
    memberModel as any,
    connectionsModel as any,
    accessTokenService as any,
  );
}

async function memberWith(type: string, password: string) {
  return {
    id: '1',
    username: 'user',
    type,
    groups: [],
    password: await passwords.hashPassword(password),
    save: jest.fn(),
  } as any;
}

const invalidCredentials = {
  status: 401,
  message: 'Invalid username or password',
};

describe('MembersService.login', () => {
  it('uses the current enabled LDAP connection and never logs directory output', async () => {
    const member = await memberWith('ldap', 'unusable');
    const service = serviceFor(member);
    const binding = {
      system: 'LDAP',
      enabled: true,
      url: 'ldaps://fictional.example',
    };
    jest
      .spyOn((service as any).connectionsModel, 'find')
      .mockResolvedValue([binding]);
    const debug = jest.spyOn((service as any).logger, 'debug');
    const auth = jest.mocked(authenticate);
    auth.mockResolvedValue({ directoryAttribute: 'confidential' } as any);
    const data = { username: 'user', password: 'fictional' };
    expect(await service.login(data, false)).toBe(member);
    expect(JSON.stringify(debug.mock.calls)).not.toContain('confidential');
    auth.mockClear();
    binding.enabled = false;
    await expect(service.login(data, false)).rejects.toMatchObject(
      invalidCredentials,
    );
    expect(auth).not.toHaveBeenCalled();
  });

  // SSO members used to be created with an empty password
  it.each([false, true])(
    'rejects an empty password for an SSO member (issueToken: %s)',
    async (issueToken) => {
      const member = await memberWith('openId', '');

      await expect(
        serviceFor(member).login(
          { username: 'user', password: '' },
          issueToken,
        ),
      ).rejects.toMatchObject(invalidCredentials);
    },
  );

  it('rejects a matching password for an SSO member without locking it', async () => {
    const member = await memberWith('openId', 'secret');

    await expect(
      serviceFor(member).login({ username: 'user', password: 'secret' }, false),
    ).rejects.toMatchObject(invalidCredentials);
    expect(member.save).not.toHaveBeenCalled();
  });

  it.each(['', undefined])(
    'rejects password %p for a local member with an empty password',
    async (password) => {
      await expect(
        serviceFor(await memberWith('local', '')).login(
          { username: 'user', password },
          false,
        ),
      ).rejects.toMatchObject(invalidCredentials);
    },
  );

  it('rejects a wrong password for a local member', async () => {
    await expect(
      serviceFor(await memberWith('local', 'secret')).login(
        { username: 'user', password: 'wrong' },
        false,
      ),
    ).rejects.toMatchObject(invalidCredentials);
  });

  it('does the work of a check for an unknown username', async () => {
    const dummy = jest.spyOn(passwords, 'dummyVerification');
    await expect(
      serviceFor(null).login({ username: 'nobody', password: 'x' }, false),
    ).rejects.toMatchObject(invalidCredentials);
    expect(dummy).toHaveBeenCalledWith('x');
    dummy.mockRestore();
  });

  it('refuses a password that cannot be hashed without checking it', async () => {
    const member = await memberWith('local', 'secret');
    const verify = jest.spyOn(passwords, 'verifyPassword');
    for (const password of ['x'.repeat(1025), 'a\ud800']) {
      await expect(
        serviceFor(member).login({ username: 'user', password }, false),
      ).rejects.toMatchObject(invalidCredentials);
    }
    expect(verify).not.toHaveBeenCalled();
    verify.mockRestore();
  });

  it('never accepts a stored value that is not a hash', async () => {
    const member = await memberWith('local', 'secret');
    member.password = 'secret';
    await expect(
      serviceFor(member).login({ username: 'user', password: 'secret' }, false),
    ).rejects.toMatchObject(invalidCredentials);
  });

  // A blocked account is answered like a wrong password, after the same
  // work: neither tells that the username exists or is blocked
  it.each([
    ['blocked', { blocked: true }],
    ['temporarily blocked', { temporaryBlocked: true }],
  ])(
    'answers a %s member like a wrong password, also with the right one',
    async (_, state) => {
      for (const password of ['secret', 'wrong']) {
        const member = {
          ...(await memberWith('local', 'secret')),
          ...state,
          lastInvalidLoginAttemptDate: new Date(),
        };
        const dummy = jest.spyOn(passwords, 'dummyVerification');
        await expect(
          serviceFor(member).login({ username: 'user', password }, true),
        ).rejects.toMatchObject(invalidCredentials);
        expect(dummy).toHaveBeenCalledWith(password);
        dummy.mockRestore();
      }
    },
  );

  it('accepts the right password for a local member', async () => {
    const member = await memberWith('local', 'secret');

    await expect(
      serviceFor(member).login({ username: 'user', password: 'secret' }, false),
    ).resolves.toBe(member);
  });
});
