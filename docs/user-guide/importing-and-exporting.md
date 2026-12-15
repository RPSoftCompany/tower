# Importing and exporting variables

The variables of a configuration, or the constant variables of a level, can be written to a file and read from one, for example to copy them to another path or to keep them outside Tower. Both are in the menu **More actions** (`⋯`) of the Configuration page.

## Exporting

- **Export to a file** writes the variables on the page, including changes not saved yet, to a JSON file. Passwords are left out: each is marked as omitted.
- **Export with passwords…** writes the **saved** version with the values of its passwords, after a confirmation: the file contains them in plain text, and anyone who gets it can read them. Changes not saved are not included. Tower records the export in the audit log, with how many passwords it contains. Only users who could show those passwords one by one can export them.

References to Vault, AWS Secrets Manager and Azure Key Vault secrets are written as they are: they are not secrets.

## Importing

1. Select **Import from a file**, choose the file, and select **Import**.
2. Tower checks the file, then shows **Import variables?**, a summary of what will change: the variables added, changed and removed, and what happens to each password.
3. Confirm, and the variables of the file replace those on the page. **Cancel** leaves the page as it was.
4. Review them, and select **Save changes**: nothing is saved before.

Passwords in a file without their values:

- are **kept**, if the configuration has a saved password of the same name: a file exported without passwords and imported back keeps them;
- otherwise must be **entered** before saving, or the variable removed.

A file is refused, and nothing imported, if it is not valid, is larger than 5 MiB, has more than 10,000 variables, repeats a name, has an unknown type or a value that does not fit its type, or holds constant variables for a configuration, or the reverse. The message names the first problem. Files exported by Tower 3.x can be imported too.

The format of the files is described in [Files of variables](../import-export-4.0.md).
