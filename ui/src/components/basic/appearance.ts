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

import { QVueGlobals } from 'quasar';

/**
 * The appearance chosen, kept in local storage as `theme` (the key Tower
 * has always used): light, dark, or system, which follows the operating
 * system. Dark when nothing was chosen.
 */
export type Appearance = 'light' | 'dark' | 'system';

export const APPEARANCES: Array<{ label: string; value: Appearance }> = [
	{ label: 'Light', value: 'light' },
	{ label: 'Dark', value: 'dark' },
	{ label: 'System', value: 'system' },
];

export const appearanceOf = ($q: QVueGlobals): Appearance => {
	const stored = $q.localStorage.getItem('theme');
	return stored === 'light' || stored === 'system' ? stored : 'dark';
};

// Quasar's 'auto' follows the system, also when it changes
export const applyAppearance = ($q: QVueGlobals) => {
	const appearance = appearanceOf($q);
	$q.dark.set(appearance === 'system' ? 'auto' : appearance === 'dark');
};

export const setAppearance = ($q: QVueGlobals, appearance: Appearance) => {
	$q.localStorage.set('theme', appearance);
	applyAppearance($q);
};
