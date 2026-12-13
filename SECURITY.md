# Security

Only the latest version of Tower receives security fixes.

## Reporting a vulnerability

Please do not create a public issue. Use
[a private report](https://github.com/RPSoftCompany/tower/security/advisories/new)
instead and describe how to reproduce the problem and which version it affects.

## Audit records saved before Tower 3.7

Before 3.7, the audit log saved requests as they came: request bodies and
query parameters may contain plaintext passwords, tokens, connection
credentials and values of password variables.

- Since 4.0 the audit API never returns them: bodies, query parameters, paths
  and errors are checked when read, and what cannot be checked is withheld.
  Searching and filtering cannot match them either.
- The records themselves are unchanged. The credentials are still in the
  `audit` collection, and in every backup of the database made while the
  records existed.
- Review the credentials that were entered or changed through Tower before
  3.7, and change those that matter.
- Audit records are kept for `AUDIT_TTL` days; if it is not set, they are
  kept indefinitely. Setting it removes old records from the database, not
  from backups.
