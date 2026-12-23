# Sign-in methods

Users sign in with a Tower password, their LDAP account, or single sign-on. Several methods can be on at the same time. What users see is described in [Signing in and your account](../user-guide/signing-in.md).

## Tower passwords

Always available. Administrators create the users, and give them temporary passwords: see [Users, groups and permissions](users-and-groups.md#adding-a-local-user).

## LDAP

In **Settings → Connections → LDAP**:

1. Turn on **Allow users to sign in to Tower with their LDAP accounts**.
2. Enter the directory's **URL**, such as `ldaps://ldap.acme.example:636`, and the **Base DN** where users are searched for, such as `ou=people,dc=acme,dc=example`.
3. Enter the **User DN** and its password: the account Tower signs in with to search for users.
4. Under **User mapping**, enter the **Username attribute**, matched with the name entered to sign in, such as `uid`, and the **Display attribute**, shown as the user's name, such as `cn`.
5. Optionally, choose **Default LDAP user groups**, given to LDAP users when their Tower account is created.
6. **Test** checks that the directory accepts the User DN and its password; users and the mapping are not checked. Then select **Save changes**.

Users sign in with their directory name and password. Their Tower account is created at their first sign-in, with the default groups; administrators then manage its groups like any other. Their password stays in the directory.

**Least privilege:** the User DN needs only to read the users under the Base DN. Use `ldaps://`, so that passwords do not cross the network in clear text.

**Troubleshooting:** when a user cannot sign in, check that the Username attribute has the name they enter, and that the user is under the Base DN. A failed sign-in says only **Invalid username or password.**

## Single sign-on

Tower stores registrations in MongoDB. Google, GitHub, tenant-specific Microsoft Entra ID and generic OpenID Connect (OIDC) each support multiple registrations. Manage them in **Settings → Users and permissions → Authentication**. The protected local administrator stays available independently. LDAP remains under Connections.

1. Choose **Add provider** and select a type, or select an existing provider. Give each registration a distinct, recognizable display name. Users see this name on the sign-in page.
2. Enter the registration details. Copy the generated **Redirect URI** into the identity provider’s registration. The public deployment URL determines this value. Open Tower at that same origin when testing.
3. Enter the required credentials and claims or access restrictions listed [below](#provider-api). Under **Advanced settings**, generic OIDC uses a transaction secret and a choice of signature algorithm. Choose **Replace secret** to enter a proposed value. The saved one stays in use until you save. Cancel replacement to keep it.
4. Choose **Test authentication** and allow a separate window. Complete the provider’s sign-in within ten minutes. Return to the editor to check the result. A test never creates a Tower account, changes grants or replaces your session. If the window closes too early, cancel the pending test and try again.
5. Turn on **Enable provider** and choose **Save changes**. Only a successful save changes the running service. The list continues to show saved status while you edit. Discard edits to return to the stored values.

New enabled registrations, enabling a disabled registration and changes to an enabled registration’s credentials or authentication settings require a successful test. A name-only edit, disabling or saving a disabled provider needs no test. A disabled registration still needs valid identifiers and configuration. It can wait for credentials. Changing authentication fields invalidates a test. If someone else saves first, review your edits before discarding them and loading the new values. Never retry a stale save automatically.

The first successful sign-in with a new identity creates an account with **no manual groups**. Grant access through [Users and groups](users-and-groups.md). Tower recognizes the verified subject within one registration. A username, display name or email cannot establish ownership. Two registrations cannot claim the same Tower username, even for the same person in the same tenant: the second one is refused, the sign-in page says that the username is taken, and the audit log records **Username is already used by another account**. A test does not check this. Changing an issuer, tenant, type or client ID requires a separate registration and a separate review of grants.

### Upgrade from environment settings

1. Test the protected local administrator and change any temporary password. Use the new offline CLI’s `auth-status` command with the existing keyring to inventory legacy SSO technical accounts and permanent tokens by member ID only (`integrationMemberIds`). Create dedicated application accounts, review their groups and restrictions, switch clients and confirm access. With explicit operator approval revoke the old token through **Set as technical user** with the flag off. Tower does not silently convert users or revoke permanent credentials. Affected accounts cannot sign in through SSO while awaiting review.
2. Stop all legacy writers together. Back up MongoDB, the matching `TOWER_MASTER_KEY` and the previous deployment configuration securely. Use the same configuration on every new instance. Keep the original client registrations through import. Legacy subjects omit the client ID, so verify this independently before cutover. Never mix old and new authentication writers.
3. Set `TOWER_PUBLIC_URL` to the external HTTPS origin, for example `https://tower.example.org`. An explicit port and a trailing slash are allowed. Paths, userinfo, queries and fragments are rejected. HTTP is for loopback development only. Use HTTPS for cross-site OIDC form posts so the browser can return a Secure, SameSite=None cookie. Generic OIDC also works on `http://localhost` in Chrome, but WebKit, the engine of Safari, refuses that cookie without HTTPS. Check the callback URLs below against the actual registrations. During cutover the old `OIDC_CALLBACK_HOST_OVERWRITE` takes precedence over `OIDC_CALLBACK_HOST` with TLS inferred from both certificate and key. A conflicting explicit origin stops startup. Review any non-loopback HTTP or subpath registration before changing it.
4. For generic OIDC, set deployment-only `TOWER_IDP_TRUST` before the first start. Check the issuer against discovery exactly, including trailing slashes. List every origin used for discovery, authorization, tokens, JWKS and UserInfo. Example for an internal provider and a separate key endpoint follows.

   ```json
   [
     {"origin":"https://login.example.org","privateCidrs":["10.20.0.0/16"]},
     {"origin":"https://keys.example.org"}
   ]
   ```

   Use exact HTTPS origins. The built-in adapters use fixed public endpoints. Outbound calls check the addresses actually used for each connection, keep TLS certificate verification and refuse redirects. An explicit range permits private answers only for its origin. Loopback, link-local, unspecified, mapped IPv6 and metadata addresses remain denied. Keep proxy access logs free of callback query strings, cookies and request bodies.
5. On the **first** start supply the complete legacy sets below. A partial set, untrusted generic issuer, missing callback origin for an import, or inconsistent migration state stops startup. Verify any file path and certificate before starting. Structural validation occurs locally. Provider availability and remote credentials require a sign-in check.

| Imported method | Registration path | Inputs to remove after verification |
|---|---|---|
| OIDC | `/sso/callback` | `OIDC_CLIENT_ID`, `OIDC_ISSUER_BASE_URL`, `OIDC_USERNAME_SOURCE_FIELD`, `OIDC_SECRET`, `OIDC_SECRET_PRIVATE_KEY` |
| Google | `/sso/google/callback` | `SSO_GOOGLE_CLIENT_ID`, `SSO_GOOGLE_CLIENT_SECRET`, `SSO_GOOGLE_ALLOWED_DOMAINS` |
| GitHub | `/sso/github/callback` | `SSO_GITHUB_CLIENT_ID`, `SSO_GITHUB_CLIENT_SECRET`, `SSO_GITHUB_ALLOWED_ORGANIZATIONS` |

A successful first start records completion **even when no provider was configured**. Later environment values cannot add, replace or restore registrations. After checking local access, sign-in for each provider, member IDs and groups, remove the import inputs. Remove the two old host variables once the explicit origin is verified. Keep the public URL and trust policy in the deployment. If import fails, fix the configuration and restart. Never delete the completion marker to force an import. For rollback, stop new writers and restore the coordinated backup, original key and deployment together. Account for changes made since the backup.

### Provider API

Use an expiring Tower session with current administrator permissions. Local and externally authenticated administrators can manage providers from their existing session without entering another password. `GET /authenticationProviders` returns the providers, revisions, callback URLs, configured flags and accounts awaiting review. It never returns stored credentials.

For a new registration, `GET /authenticationProviders/new` returns an ID and callback URL without writing a provider. Submit the following example to `POST /authenticationProviders/{id}/save` to create a disabled provider without a secret.

```json
{
  "revision": 0,
  "enabled": false,
  "identity": {"type":"google","clientId":"fictional-client"},
  "configuration": {"name":"Example workspace","allowed":["example.org"]}
}
```

For edits, omit `identity` and supply the current numeric `revision`. Each save replaces the non-secret fields. Include `name` and the applicable fields below. Omit a credential to keep it, send a nonempty string to replace it, or null to clear it where allowed.

Use `POST /authenticationProviders/{id}/{action}` for these operations.

- **test** takes the proposed save body, including replacements. It returns `url`, `testId` and `expiresAt` and sets a separate HttpOnly cookie. Follow the URL in the same browser. Tower verifies the callback and the configured access restrictions.
- **test-result** takes `{"testId":"…"}` from the initiating session. Wait for `verified`. A `pending`, `failed` or `invalidated` result cannot authorize a protected save.
- **save** takes the same proposal and, when required, its verified `testId`. HTTP 422 means the proof is missing or invalid. HTTP 409 means the version conflicts. An authentication change, disablement or deletion ends that registration’s expiring sessions. A display-name change preserves those sessions.
- **delete** takes the revision and removes the registration and credentials. Prefer disabling for reversible changes. Historical member links remain tied to the retired ID. Recreating the registration cannot take them over.
- **associate** takes the revision and is for quarantined legacy accounts only. Independently verify the person, the intended registration, their immutable subject at the provider and the original Tower grants. Supply `memberId` and `verifiedSubject` (the provider's raw stable subject, without the issuer prefix). For GitHub use the numeric account ID as a string. Never infer this value from a username or email. Resolve technical status and permanent tokens first. The next sign-in must prove that precise subject. Accounts with duplicate or missing subjects require individual review.

| Type | Additional identity fields | Configuration beyond name |
|---|---|---|
| `google` | None | `allowed` workspace domains and `credentials.clientSecret` |
| `github` | None | `allowed` organization names and `credentials.clientSecret` |
| `entra` | `tenantId` as a GUID | `usernameClaim` and `credentials.clientSecret` |
| `oidc` | `issuer` | `usernameClaim`, `algorithm` (RS256 or HS256), `credentials.transactionSecret` of at least 32 characters and, for HS256, `credentials.clientSecret` |

Choose a unique, issuer-controlled username claim. Register the exact generated URL. Generic OIDC uses ID token form post by default. UserInfo and the other methods use authorization code with PKCE. Entra does not query Graph unless configured below.

### External group membership

Microsoft Entra ID and generic OpenID Connect registrations can give users Tower groups from the groups they have at the provider. Google and GitHub cannot. Memberships are resolved at each sign-in and never in between.

1. In **Authentication**, open the registration and turn on **Grant Tower groups from external groups**.
   - Entra asks **Microsoft Graph** and needs the delegated `User.Read` permission. Group claims in tokens are not used.
   - For OpenID Connect choose **ID token claim** or **UserInfo claim**, and name the claim that contains the list of groups.
2. Choose the **Membership policy**. With **Combined**, groups assigned in Tower and external groups both grant permissions. With **External only**, groups assigned in Tower stay assigned but grant nothing.
3. Save a new registration **disabled**. Mappings need a saved registration.
4. In **Groups**, open the Tower group and choose **Add mapping**. Enter the group's Object ID for Entra, or the exact value of the claim for OpenID Connect. The descriptive name is only for recognizing it. Several external groups can map to one Tower group.
5. Back in **Authentication**, choose **Test authentication**. Without mappings an Entra test does not contact Microsoft Graph, and Tower says that the groups were not checked. Add a mapping and test again.
6. Turn on **Enable provider** and save. Later changes to an enabled registration, other than its name, end its open sessions. Tower asks first.

In **Add mapping** or **Edit mapping**, selecting a Microsoft Entra ID
registration exposes **Search groups**. Enter the first letters of a group name
and complete Microsoft sign-in in the separate window. The selected Entra app
registration needs delegated Microsoft Graph `Group.ReadBasic.All` and tenant
administrator consent for this lookup. The search uses the registration's
existing redirect URI and Tower's existing administrator permission.
Normal sign-in continues to use its existing scopes.

The dialog shows up to 20 matching group names and Object IDs. Enter a longer
prefix if more groups match. Selecting a result fills the Object ID and
descriptive name. Review the selection and choose **Save mapping** to grant
access. For generic OIDC, enter the identifier from the provider's membership
claim. Manual Object ID entry is also available for Entra.


Mapping changes are saved immediately, separately from **Save changes** and **Discard** of the group. They require current Tower administrator permissions and end a pending authentication test. Removing a mapping or changing its identifier takes the access away from the next request. Access from a new mapping starts at the next sign-in.

Deleting a Tower group keeps its mappings, which then grant nothing. A new group with the same name does not restore them. **Authentication** lists them under the registration, with **Remove**.

**Users** shows a single sign-on user's provider and policy, the groups of the last successful sign-in, and the effective permissions of each open session. Sessions can differ: each keeps the external groups verified when it started. A failed sign-in leaves the last successful result unchanged. Look for failures in **Audit**.

### External membership (administrative API)

The steps above use this API. Keep a working local administrator. First save a disabled registration. A provider ID identifies one issuer or tenant and client registration. Create separate mappings for each registration.

1. Read `GET /authenticationProviders/mappings` as an administrator for the mappings of every provider, or `GET /authenticationProviders/{id}/mappings` for one with its latest resolutions. Keep the provider's revision. Review the target Tower group's permissions and use its database ID. A label never grants access.
2. Using your administrator session, POST to `/authenticationProviders/{id}/mapping`, for example with `{"revision":1,"externalId":"engineering","groupId":"65dd6c2a0000000000000001","displayName":"Engineering"}`. Entra requires the group's object GUID. Multiple distinct pairs are allowed. Include the existing `mappingId` to replace a pair. To remove it, POST `revision` and `mappingId` to `/authenticationProviders/{id}/removeMapping`. Refresh the revision after every change. Review conflicts before retrying.
3. Include `membership` in the proposed provider configuration for the existing test and save endpoints. For generic OIDC use e.g. `{"source":"token","claim":"groups","policy":"combined"}` or change the source to `userinfo`. An optional `scope` requests one extra provider scope. Use a complete array of stable string IDs. UserInfo requires discovery, a trusted endpoint, a client secret and transaction secret, authorization code with PKCE, form post and a subject matching the verified ID token.
4. For Entra use `{"source":"graph","policy":"externalOnly"}`. Consent to delegated User.Read. [Microsoft Graph checkMemberGroups](https://learn.microsoft.com/en-us/graph/api/directoryobject-checkmembergroups?view=graph-rest-1.0) checks transitive membership for up to 20 IDs per request. Tower checks only configured IDs and ignores JWT group claims and overage links. Without mappings no Graph request is needed, so test with representative mappings before enabling. Hidden or otherwise invisible memberships may be omitted without an error. Verify actual grants with representative accounts. Tower never infers missing grants or requests broader directory permissions.
5. Test the exact proposed configuration before enabling. Tests do not update accounts, grants, normal sessions or the latest membership display. A successful test can have zero matches. Verify effective access separately after sign-in.

Omission preserves saved membership settings. New registrations default to manual groups only. Explicit `null` disables resolution and restores manual permissions, so review assignments first. Google and GitHub retain manual groups. **Combined** adds verified mappings to manual groups. **External only** ignores manual assignments. An empty successful result can therefore leave a user able only to sign out. A missing or malformed required claim or failed batch prevents sign-in even in Combined. Check provider consent, availability, trust settings and claim shape before retrying.

Directory changes take effect at the next sign-in for that session. Existing sessions remain independent. For urgent revocation block the account or remove the relevant Tower grants. Current Tower roles apply immediately on subsequent checks. Mapping deletion or reassignment removes the old grant. New grants require another sign-in. A deleted group cannot be replaced by reusing its name. Review mappings after group removal. The administrator inventory's `latest` entries describe the last successful resolution per member, including historical mapping references. They are not a list of active permissions. `GET /members/{id}/access` evaluates the open sessions of one user with the same rules as requests.

### Offline recovery

With authorized infrastructure access, set the original database URL and master key in a protected environment. From the backend directory use `node dist/cli/keys.js auth-status` to inspect IDs and state. Stop all Tower instances and wait for heartbeats to expire before making changes.

- `node dist/cli/keys.js auth-reset-admin` prompts twice on a terminal, unblocks the protected local administrator and invalidates their sessions.
- `node dist/cli/keys.js auth-disable-provider <id>` disables one registration and ends its expiring sessions.

Neither command accepts a heartbeat override. Check the audit and status before restarting. If interrupted during maintenance, confirm the operation has stopped, inspect keyring status and use the existing offline maintenance abort procedure before retrying. No recovery password or provider credentials are printed.
