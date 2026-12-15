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

Single sign-on is set with environment variables, not in **Settings**: an OpenID Connect provider, Google and GitHub, each with its own button on the sign-in page. See [Installing Tower](../operations/installation.md) for how to set them; `backend/.env_template` lists them, with comments.

| Provider | Callback URL to register | Who can sign in |
|---|---|---|
| OpenID Connect | `<callback host>/sso/callback` | Users the provider lets sign in to the application |
| Google | `<callback host>/sso/google/callback` | Users of the domains in `SSO_GOOGLE_ALLOWED_DOMAINS` |
| GitHub | `<callback host>/sso/github/callback` | Members of the organizations in `SSO_GITHUB_ALLOWED_ORGANIZATIONS` |

The Tower account of a single sign-on user is created at the first sign-in, **in no group**: they can sign in, but see nothing until an administrator adds them to groups. Their password is kept by the provider.
