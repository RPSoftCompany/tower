import { statSync } from 'fs';

/**
 * A warning when the settings file of a development installation, which holds
 * the master key and the address of the database, can be read by other users
 * of the computer. Undefined when there is nothing to say.
 *
 * Not in production: the file in the Docker image is the template, without
 * secrets, and is readable on purpose. Not on Windows, which has no such
 * permissions. Only the permissions are read, never the contents.
 */
export const settingsFileWarning = (
  file: string,
  environment = process.env.NODE_ENV,
  platform: string = process.platform,
): string | undefined => {
  if (environment === 'production' || platform === 'win32') {
    return undefined;
  }

  let mode: number;
  try {
    mode = statSync(file).mode & 0o777;
  } catch {
    return undefined;
  }

  return (mode & 0o077) === 0
    ? undefined
    : `${file} holds secrets and other users of this computer can open it (permissions ${mode.toString(8)}): run chmod 600 ${file}`;
};
