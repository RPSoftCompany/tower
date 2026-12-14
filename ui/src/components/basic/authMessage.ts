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

import { AxiosError } from 'axios';

/**
 * A message of the pages before signing in (authMessage.vue)
 */
export interface AuthMessage {
	tone: 'error' | 'info' | 'success';
	title: string;
	text?: string;
}

export const NETWORK_FAILURE: AuthMessage = {
	tone: 'error',
	title: 'Tower cannot be reached',
	text: 'Check your connection and try again.',
};

export const UNAVAILABLE: AuthMessage = {
	tone: 'error',
	title: 'Tower is unavailable',
	text: 'The server is currently unable to process sign-in requests. Please try again later.',
};

/**
 * No answer, or one of the server's failures: what a page says for both
 */
export const connectionFailureOf = (error: unknown): AuthMessage | null => {
	const status = (error as AxiosError).response?.status;
	if (status === undefined) {
		return NETWORK_FAILURE;
	}
	return status >= 500 ? UNAVAILABLE : null;
};
