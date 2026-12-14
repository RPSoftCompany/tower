import axios from 'axios';
import { argon2, randomBytes } from 'crypto';
import { promisify } from 'util';
import { decode } from 'jsonwebtoken';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';

// Passwords are stored with Argon2id, and sessions end when they expire
describe('Passwords and sessions (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const url = `http://${HOST}:${PORT}`;
  const plain = { validateStatus: () => true };

  let membersService: MembersService;
  let groupsService: GroupsService;
  let members: Model<any>;
  let accessTokens: Model<any>;
  let userId: string;
  let groupId: string;
  let token: string;
  const created: string[] = [];

  const auth = (value = token) => ({
    ...plain,
    headers: { Authorization: `Bearer ${value}` },
  });

  const login = (username: string, password: string) =>
    axios.post(`${url}/members/login`, { username, password }, plain);

  beforeAll(async () => {
    const all = await beforeAllHelper([], ['admin']);
    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    members = all.module.get(getModelToken('Member'));
    accessTokens = all.module.get(getModelToken('AccessToken'));
    token = (await login('localTest', 'localTest')).data.id;
  });

  afterAll(async () => {
    for (const id of [userId, ...created]) {
      await membersService.deleteUser(id);
    }
    await groupsService.remove(groupId);
  });

  const createMember = async (password: string) => {
    const username = `qapw${Date.now()}${created.length}`;
    const response = await axios.post(
      `${url}/members`,
      {
        username,
        password,
        type: 'local',
        display: username,
        groups: [],
        blocked: false,
        newUser: false,
        technicalUser: false,
      },
      auth(),
    );
    if (response.data?._id) {
      created.push(response.data._id);
    }
    return { username, response };
  };

  const storedOf = async (username: string) =>
    (await members.findOne({ username }).lean().exec()).password;

  it('stores Argon2id and never returns it', async () => {
    const { username, response } = await createMember('qa-Password-1');
    expect(response.status).toBe(201);
    expect(response.data.password).toBeUndefined();

    const stored = await storedOf(username);
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    expect((await login(username, 'qa-Password-1')).status).toBe(200);
    expect((await login(username, 'qa-Password-2')).status).toBe(401);
  });

  it.each([
    '$argon2id$v=19$m=65536,t=3,p=4$c2FsdHNhbHRzYWx0c2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g',
    '$2b$10$abcdefghijklmnopqrstuuMkuHsqv8ZhBLjFl0rSn/jmBYEtX3Ug2',
  ])(
    'hashes a value that looks like a hash as a password: %s',
    async (value) => {
      const { username, response } = await createMember(value);
      expect(response.status).toBe(201);
      expect(await storedOf(username)).not.toBe(value);
      expect((await login(username, value)).status).toBe(200);
    },
  );

  it('replaces a hash made with other parameters at the next login', async () => {
    const { username } = await createMember('qa-Password-3');
    const salt = randomBytes(16);
    const hash = await promisify(argon2)('argon2id', {
      message: Buffer.from('qa-Password-3'),
      nonce: salt,
      memory: 19456,
      passes: 2,
      parallelism: 1,
      tagLength: 32,
    });
    const b64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');
    const old = `$argon2id$v=19$m=19456,t=2,p=1$${b64(salt)}$${b64(hash)}`;
    await members.updateOne({ username }, { $set: { password: old } });

    expect((await login(username, 'qa-Password-3')).status).toBe(200);
    const stored = await storedOf(username);
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    expect((await login(username, 'qa-Password-3')).status).toBe(200);
  });

  it('refuses passwords that cannot be hashed', async () => {
    const { response } = await createMember('x'.repeat(1025));
    expect(response.status).toBe(400);
    expect(response.data.message).toBe(
      'The password must be at most 1024 bytes of valid text',
    );
    expect((await login('localTest', 'x'.repeat(1025))).status).toBe(401);
  });

  it('ends a session when its time has passed, also with a valid JWT', async () => {
    const session = (await login('localTest', 'localTest')).data.id;
    const roles = () => axios.get(`${url}/members/getUserRoles`, auth(session));
    expect((await roles()).status).toBe(200);

    // The JWT itself is still valid: only the record says it expired
    const { nonce } = decode(session) as any;
    const record = await accessTokens.findById(nonce).lean().exec();
    await accessTokens.updateOne(
      { _id: nonce },
      {
        $set: { created: new Date(Date.now() - (record.ttl + 60) * 1000) },
      },
    );
    expect((await roles()).status).toBe(401);

    // A technical token (ttl -1) does not expire
    await accessTokens.updateOne({ _id: nonce }, { $set: { ttl: -1 } });
    expect((await roles()).status).toBe(200);
  });
});
