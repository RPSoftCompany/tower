import {
  errorForAudit,
  errorOf,
  pathOf,
  payloadOf,
  REDACTED,
  sanitizeText,
  serializeForAudit,
} from '../src/helpers/auditSanitizer';

// Fictional and unique, so any appearance is a leak
const S = {
  password: 'fict-pw-7Hq2LxV9',
  token: 'fict-tok-Zr81Kp3W',
  ldap: 'fict-ldap-Ub55Qn0D',
  vault: 'fict-vault-Ma09Xe4T',
  aws: 'fict-aws-Ps73Hw1C',
  azure: 'fict-azure-Gk40Ty6N',
  kube: 'fict-kube-Dw28Jr7E',
  scp: 'fict-scp-Lv62Ob3S',
  header: 'fict-hdr-Fy17Wq5M',
  variable: 'fict-var-Ce93Np8R',
  constant: 'fict-const-Ha36Vs2K',
  session: 'fict-sess-Ro74Ig9B',
  key: 'fict-ssh-Qx05Ul4A',
};
const ALL = Object.values(S);

const expectNone = (value: unknown) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);

  for (const secret of ALL) {
    expect(text).not.toContain(secret);
  }
};

// A request body of Tower 3.6, as it was saved
const historicalBody = JSON.stringify({
  items: [
    { url: 'ldap://ldap', bindDN: 'cn=admin', bindCredentials: S.ldap },
    { url: 'https://vault', token: S.vault },
    { accessKeyId: 'AKIA', secretAccessKey: S.aws },
    { clientId: 'c', clientSecret: S.azure },
    { clusterUrl: 'https://k8s', token: S.kube },
    { host: 'h', username: 'u', password: S.scp },
  ],
  headers: [{ name: 'X-Api', value: S.header, sensitive: true }],
  variables: [
    { name: 'db', type: 'password', value: S.variable },
    { name: 'port', type: 'number', value: 5432 },
    { name: 'mystery', value: S.constant },
  ],
  nested: { deeper: [{ adminPassword: S.password, sessionId: S.session }] },
});

describe('audit sanitizer', () => {
  it('removes credentials from a historical body and says so', () => {
    const payload = payloadOf(historicalBody);

    expectNone(payload);
    expect(payload).toMatchObject({
      state: 'recorded',
      format: 'json',
      redactedOnReading: true,
      // Nothing tells whether values were removed before saving
      redactedBeforeSaving: null,
    });
    const body = JSON.parse((payload as any).text);
    expect(body.variables[1].value).toBe(5432);
    expect(body.items[0].bindDN).toBe('cn=admin');
  });

  it('withholds the value of a variable of no known type', () => {
    const body = JSON.parse(
      (payloadOf(JSON.stringify({ name: 'x', value: S.constant })) as any).text,
    );

    expect(body.value).toBe(REDACTED);
  });

  it('recognizes values removed by Tower 3.7, but not every ***', () => {
    const payload = payloadOf(
      JSON.stringify({ password: '***', name: '***', note: 'a *** b' }),
    );

    expect(payload).toMatchObject({
      redactedBeforeSaving: true,
      redactedOnReading: false,
    });
    expect(JSON.parse((payload as any).text)).toEqual({
      password: REDACTED,
      name: '***',
      note: 'a *** b',
    });
  });

  it('reports what the record says about removal before saving', () => {
    const saved = serializeForAudit({ password: S.password, name: 'n' });

    expect(saved.redacted).toBe(true);
    expectNone(saved.value);
    expect(payloadOf(saved.value, true)).toMatchObject({
      redactedBeforeSaving: true,
      redactedOnReading: false,
    });
    expect(payloadOf('{"name":"n"}', false)).toMatchObject({
      redactedBeforeSaving: false,
    });
  });

  it('withholds what cannot be parsed, and never returns it', () => {
    const malformed = `{"password":"${S.password}"`;

    expect(payloadOf(malformed)).toEqual({
      state: 'withheld',
      reason: 'unparseable',
    });
    expect(payloadOf({ password: S.password })).toEqual({
      state: 'withheld',
      reason: 'unsupported',
    });
  });

  it('distinguishes not recorded from empty', () => {
    expect(payloadOf(undefined)).toEqual({ state: 'notRecorded' });
    expect(payloadOf('{}')).toEqual({ state: 'empty' });
    expect(payloadOf('[]')).toEqual({ state: 'empty' });
    expect(errorOf(undefined)).toEqual({ state: 'notRecorded' });
  });

  it('removes malformed JSON nested in a query parameter', () => {
    const payload = payloadOf(
      JSON.stringify({ filter: `{"where":{"password":"${S.password}"` }),
    );

    expectNone(payload);
    expect(JSON.parse((payload as any).text).filter).toBe(REDACTED);
  });

  it('removes credentials from free text', () => {
    const texts = [
      `Request failed: Authorization: Bearer ${S.token}`,
      `login with password=${S.password} refused`,
      `{"token": "${S.token}"`,
      `could not reach https://admin:${S.password}@vault.local/v1`,
      `jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.${S.token}`,
      `-----BEGIN OPENSSH PRIVATE KEY-----\n${S.key}\n-----END OPENSSH PRIVATE KEY-----`,
      `key rejected: ${'a1B2'.repeat(10)}${S.key}`,
      `client_secret: ${S.azure}; session_id=${S.session}`,
    ];

    for (const text of texts) {
      const sanitized = sanitizeText(text);
      expectNone(sanitized.value);
      expect(sanitized.redacted).toBe(true);
    }

    expect(sanitizeText('Variable port: rule failed')).toEqual({
      value: 'Variable port: rule failed',
      redacted: false,
      masked: false,
    });
  });

  it('sanitizes errors before saving and when reading', () => {
    expectNone(errorForAudit(`token=${S.token}`).value);
    expectNone(errorForAudit({ message: 'x', password: S.password }).value);
    expect(errorForAudit(`{"password":"${S.password}"`).value).toBe(REDACTED);

    const historical = errorOf(`Vault said: X-Vault-Token: ${S.vault}`);
    expectNone(historical);
    expect(historical).toMatchObject({
      state: 'recorded',
      format: 'text',
      redactedOnReading: true,
    });
    expect(errorOf(`["${S.password}"`)).toEqual({
      state: 'withheld',
      reason: 'unparseable',
    });
  });

  it('removes credentials from paths, and keeps ids', () => {
    expect(pathOf('/configurations/6b1c61c32b3e20762be87841')).toBe(
      '/configurations/6b1c61c32b3e20762be87841',
    );
    expectNone(pathOf(`/v1/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.${S.token}`));
    expect(pathOf(undefined)).toBe(REDACTED);
  });
});
