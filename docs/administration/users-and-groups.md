# Users, groups and permissions

Users get permissions only from the **groups** they belong to. Administrators manage both in **Settings**.

## The administrator

The first start of Tower creates the user `admin`, with the password set in `ADMIN_PASSWORD`, or a random one written once to the log; it must be changed at the first sign-in. See [Quick start](../getting-started/quick-start.md). This user has every permission, and groups do not apply to it. Other users become administrators through a group with the **Administrator** permission.

## Users

**Settings → Users and permissions → Users** lists the users. There are three kinds:

| Kind | Password | Created |
|---|---|---|
| Local | Kept by Tower | By an administrator: **Add user** |
| LDAP | Kept in the directory | At their first sign-in; see [Sign-in methods](sign-in.md) |
| Single sign-on | Kept by the identity provider | At their first sign-in |

### Adding a local user

1. Select **Add user**, enter the **Username** and select the groups.
2. Select **Save changes**. Tower shows a **temporary password**, once: give it to the user.

The user must change it at the first sign-in. **Reset password** gives a new temporary password the same way.

A user who is in no group can sign in, but sees nothing.

### Blocking a user

**Block user** stops the user at once: signing in, open sessions and access tokens all stop working. **Unblock user** lets them in again. Users are blocked rather than deleted, so that their versions and audit records keep pointing to them.

### Technical users

Human SSO accounts cannot become technical accounts. Review existing integrations before [migrating single sign-on](sign-in.md#upgrade-from-environment-settings).

Applications and scripts read configurations as **technical users**. **Set as technical user** gives the account an **access token** that never expires: **Show token** and **Copy token** show it. Setting or revoking the technical user replaces the token, and the previous one stops working.

Give each application its own technical user, in a group with only the permissions it needs: usually **View configurations** and the permissions of the values it reads. See [Your first application integration](../getting-started/first-integration.md).

## Groups

**Settings → Users and permissions → Groups** lists the groups. **Add group**, name it, and select its permissions:

| Permission | Allows |
|---|---|
| **Administrator** | Every permission on every value, and **Settings** |
| **View configurations** | Read configurations and constant variables, also through `/v1` |
| **Modify configurations** | Save and promote configurations; needs View configurations |
| **View base values** | See the values of each base and their rules |
| **Modify base values** | Add, change and delete values; needs View base values |
| **Modify constant variables** | Add and change constant variables; needs View configurations |

Then the custom permissions of values, if any. Giving or removing **Administrator** asks for a confirmation.

Deleting a group removes its permissions from its members; the users are not deleted.

**External group mappings** give the group to users who are in a group of their identity provider. Each mapping is saved immediately, separately from the permissions. See [External group membership](sign-in.md#external-group-membership).

## Custom permissions

By default, every user with **View configurations** sees the configurations of every value. To hide a value, such as `Application: billing-api`, from everyone but some groups:

1. In **Settings → Users and permissions → Custom permissions**, choose the base, select the value, and select **Save changes**.
2. Tower creates three permissions for it: **View billing-api**, **Modify billing-api** and **Modify constants of billing-api**.
3. In **Settings → Users and permissions → Groups**, give them to the groups that need them.

| Permission | Allows, with the general permission |
|---|---|
| View *value* | See the value, its configurations and its constants. Without it, the value does not exist for the user |
| Modify *value* | Change the value and its rules, and save its configurations |
| Modify constants of *value* | Change the constant variables set at the value |

A value is restricted only once it is selected there. Deselecting it deletes its permissions and makes it visible to everyone again; Tower asks to confirm, and names the groups that would get them back if it is selected later.

The permissions are named `configurationModel.<Base>.<value>.view`, `configurationModel.<Base>.<value>.modify` and `constantVariable.<Base>.<value>.modify`. Applications reading a restricted value need its View permission too.

::: tip Least privilege
Restrict production values, and give their Modify permissions to few groups. Technical users rarely need anything but View.
:::
