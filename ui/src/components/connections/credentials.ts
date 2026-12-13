/*
 * Copyright RPSoft 2019,2023. All Rights Reserved.
 * This file is part of RPSoft Tower.
 *
 * Tower is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * Tower is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
 */

/**
 * Credentials of connections are write-only: the API returns only
 * `<field>Configured`. In a draft, a credential is the change: undefined (or
 * nothing typed yet) keeps the saved one, a text replaces it, null removes it.
 */
export type SecretChange = string | null | undefined;

// Something will be changed by saving
export const secretChanged = (value: SecretChange) => value === null || !!value;

// After saving, a credential will be there
export const hasSecret = (configured: unknown, value: SecretChange) =>
	value === null ? false : !!value || !!configured;

/**
 * The values sent: a credential not changed is left out.
 */
export const withSecrets = <T extends object>(
	values: T,
	fields: Array<string>,
) => {
	const result = { ...values } as Record<string, unknown>;
	for (const field of fields) {
		if (result[field] !== null && !result[field]) {
			delete result[field];
		}
		delete result[`${field}Configured`];
	}
	return result;
};
