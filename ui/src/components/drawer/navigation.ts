/*
 * Copyright RPSoft 2019,2026. All Rights Reserved.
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

import { computed } from 'vue';
import { basesStore } from 'stores/bases';
import { userStore } from 'stores/user';
import { Base } from 'components/bases/base';
import { LinkProps } from 'components/drawer/types';

/**
 * Where the main navigation leads, for the sidebar and for the drawer of
 * small windows: one definition, with the same permissions.
 */
export interface NavigationLink {
	title: string;
	link: string;
	icon: string;
	checkRegEx: RegExp;
}

export interface NavigationGroup {
	label: string;
	icon: string;
	items: Array<LinkProps>;
}

export type NavigationEntry =
	| ({ kind: 'link'; key: string } & NavigationLink)
	| ({ kind: 'group'; key: string } & NavigationGroup);

const ARCHIVE: Array<NavigationLink> = [
	{
		icon: 'sym_o_inventory_2',
		link: '/archive',
		title: 'Archive',
		checkRegEx: /^\/archive/,
	},
	{
		icon: 'sym_o_history',
		link: '/timeArchive',
		title: 'Time Archive',
		checkRegEx: /^\/timeArchive/,
	},
	{
		icon: 'sym_o_search',
		link: '/findVariable',
		title: 'Find Variable',
		checkRegEx: /^\/findVariable/,
	},
];

export const useNavigation = () => {
	const basesSt = basesStore();
	const userSt = userStore();

	// In the order of the hierarchy
	const bases = computed((): Array<NavigationLink> => {
		const array: Array<NavigationLink> = [];
		basesSt.getBases.forEach((el: Base) => {
			array[el.sequenceNumber] = {
				icon: el.icon ?? '',
				link: `/bases/${el.name}`,
				title: el.name,
				checkRegEx: new RegExp(`^/bases/${el.name}`),
			};
		});
		return array;
	});

	const main = computed((): Array<NavigationEntry> => [
		{
			kind: 'link',
			key: 'configuration',
			icon: 'sym_o_settings',
			link: '/configuration',
			title: 'Configuration',
			checkRegEx: /^\/configuration(\/)*.*/,
		},
		{
			kind: 'link',
			key: 'deliveries',
			icon: 'sym_o_local_shipping',
			link: '/deliveries',
			title: 'Deliveries',
			checkRegEx: /^\/deliveries/,
		},
		{
			kind: 'group',
			key: 'archive',
			icon: 'sym_o_archive',
			label: 'Archive',
			items: ARCHIVE,
		},
		{
			kind: 'group',
			key: 'bases',
			icon: 'sym_o_domain',
			label: 'Bases',
			items: bases.value,
		},
	]);

	// Only for administrators
	const settings = computed((): NavigationLink | null =>
		userSt.hasAdminRights
			? {
					icon: 'sym_o_tune',
					link: '/settings',
					title: 'Settings',
					checkRegEx: /^\/settings(\/)*.*/,
				}
			: null,
	);

	return { main, settings };
};
