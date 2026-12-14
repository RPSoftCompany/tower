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

export interface Hook {
	url: string;
	description?: string;
	template: string;
	method: string;
	headers?: Array<HookHeader>;
	// nonSensitive: variables of sensitive types are left out of the body
	payload?: 'nonSensitive' | 'all';
	_id?: string;
}

export interface HookParent {
	_id?: string;
	method: string;
	model: string;
	hooks: Array<Hook>;
}

/**
 * A sensitive header's value is never sent to the browser: valueConfigured
 * says one is saved. In a draft, its value is the change: undefined keeps the
 * saved one, a text replaces it.
 */
export interface HookHeader {
	name: string;
	value?: string | undefined;
	sensitive?: boolean;
	valueConfigured?: boolean;
}
