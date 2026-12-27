# Failures of Vault, AWS and Azure: plan

Status: **approved and implemented**, 2026-12-27, with two changes to the
recommendations: see [Decisions](#decisions).
The measurements are in the investigation, `docs/secret-provider-failures.md`.

## Found while planning

- **A signal alone does not end every call.** Probes with SDK versions of
  4.1.0 and a sign-in that never answers:

  | Step | With `AbortSignal` |
  | --- | --- |
  | AWS, taking a role with a web identity (STS) | still waiting after 8 s, limit 2 s |
  | AWS, the next read with the same connection | still waiting too: it shares the sign-in that hangs |
  | AWS, STS with its own `requestTimeout` and `throwOnRequestTimeout` | ends after 2 s |
  | Azure, getting a token | still waiting after 6 s, limit 1 s |

  So the limit has to go around the whole call, and STS needs one of its own.
- **`warn` is not written by default** (`LOG_LEVEL` is `["log","error"]`).
  Failures are therefore logged as errors. Why a redirect of Vault was not
  followed is still a warning, and needs the separate change that adds it.
- **`docker stop` waits 10 seconds** before it kills the container, less than a
  `SECRETS_TIMEOUT` an administrator may set.
- **Vault answers 403, not 404, for a path outside the token's policy.** A
  mistyped path can therefore be `denied`, and fail, where it is empty today.

## Behaviour

| Result | When | `/v1` | Delivery |
| --- | --- | --- | --- |
| `ok` | a value, also empty, `0`, `false` | 200 | sent |
| `missing` | no such secret; for Vault, also no such name in it | 400 | failed, nothing sent |
| `denied` | credential refused, 401, 403 | 502 | failed, nothing sent |
| `unavailable` | connection, DNS, TLS, 429, 5xx, a redirect not followed | 502 | failed, nothing sent |
| `timeout` | no complete answer in time | 504 | failed, nothing sent |

Not changed: Vault turned off or without a token for the configuration gives an
empty value; AWS and Azure without a matching rule give the name of the secret;
a name that is not in an AWS secret has no value; references not allowed are 400.

With several Vault tokens, the first `ok` is used. Without one, the read fails
with the worst result of its tokens: `timeout`, `unavailable`, `denied`, `missing`.

The answer is Tower's own text, such as `The Vault secret of the variable
db.password could not be read: access denied`. The log has the provider, the
result and the ID of the connection. Neither has the path, the address or the
text of the provider.

## Changes

1. **`connections/secretProviders.ts`, new:** the error with its result and
   status, one function per provider that turns its errors into a result, and
   the outer limit.
2. **`connections.service.ts`:** the three reads use it. `requestVault` returns
   a result instead of `''`, and keeps `0` and `false`.
3. **`v1.service.ts`:** one limit for all secrets of a configuration; Vault
   variables are read 10 at a time, so that a large configuration does not
   reach a rate limit of Vault, which would now fail it.
4. **`awsCredentials.ts`:** a limit for STS, so that a sign-in that hangs does
   not block later reads. After a timeout, the next read gets a new client.
5. **`settings.ts`, `main.ts`:** `SECRETS_TIMEOUT`, in seconds, 5 by default,
   checked at start.
6. **Shutdown:** reads still open 3 seconds after Tower is told to stop end as
   `timeout`, so that Tower stops within the 10 seconds of Docker.
7. **Test of a connection** for the three providers gets the same limit: it can
   hang, and block shutdown, in the same way.
8. **Documentation:** the three integration pages, `resolution.md`,
   `environment.md`, and the changelog with a note for those who upgrade.

## Tests

- Every failure of the investigation, for `/v1` and for a delivery to a local
  cluster that records what it receives: nothing may arrive.
- `0`, `false` and a deliberately empty value; several variables, one failing;
  several tokens; an answer in drops; a sign-in that hangs.
- No text of a provider, path or address in answers, logs or delivery records.
- The built Tower, a hung provider and SIGTERM: it stops in time, exit code 0.

## Decisions

Made by the owner on 2026-12-27:

1. **Missing Vault secrets:** an error, 400. *Recommended was:* empty, with a
   warning.
2. **Status:** 502 for `denied` and `unavailable`, 504 for `timeout`.
3. **Limit:** 5 seconds for a configuration, and 3 when stopping. *Recommended
   was:* 10. Azure needed 5.6 s for its 4 tries on a server error, so such an
   error is now usually a `timeout`.
4. **Text of the provider:** replaced by Tower's.
