# Signing in and your account

## Signing in

Open the address of your Tower and sign in with the username and password of your account. Depending on how your Tower is set up, your account is:

- a **local account** of Tower;
- an account of your organization's **directory** (LDAP): sign in with its username and password in the same form;
- an account of a **single sign-on** provider. Choose **Sign in with** followed by the name your administrator gave you. Several buttons can use the same provider icon. Only enabled registrations appear.

If you opened a link to a page of Tower before signing in, Tower opens that page once you have signed in.

### The first sign-in

When an administrator creates a local account for you, they give you a temporary password. At the first sign-in, Tower asks you to choose a new one: enter it in **New password** and **Confirm new password**, and select **Change password**. Then sign in again with the new password.

### When signing in fails

| Message | Meaning |
|---|---|
| Invalid username or password. | The username or the password is wrong. Tower does not say which. |
| Too many sign-in attempts | Too many failed attempts; wait before trying again. After several wrong passwords, an account is blocked for a while, as set up by the administrator. |
| Tower is unavailable / Tower cannot be reached | Tower, or the network to it, does not answer. Try again later, or tell the administrator. |

A blocked account cannot sign in until an administrator unblocks it.

## Your session

You stay signed in in every tab of the browser, until you sign out or the session ends; administrators choose how long it lasts. When it has ended, Tower shows **Your session has expired**: sign in again, and Tower returns to the page you were on.

The session is kept in a cookie that scripts of the page cannot read.

## The account menu

Select your name at the bottom of the menu to:

- **Change password**, for local accounts. Accounts of a directory change their password in the directory.
- **Change theme**, between light and dark. The sign-in page also has an **Appearance** choice: **Light**, **Dark** or **System**, which follows your operating system. Tower remembers the choice in this browser.
- **Sign out**.

## What you can do

What you see depends on the permissions of your groups, given by an administrator:

- With the permission to view configurations, you can open them; with the permission to change them, you can also edit and save them. Without it, a configuration is read-only.
- Some values, such as an application or an environment, may have permissions of their own. Configurations of a value you have no permission for are not shown at all.
- **Settings** are shown only to administrators.

If something you need is missing, ask an administrator which group gives it.
