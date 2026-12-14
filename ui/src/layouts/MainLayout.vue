<!--
  - Copyright RPSoft 2019,2023. All Rights Reserved.
  - This file is part of RPSoft Tower.
  -
  - Tower is free software: you can redistribute it and/or modify
  - it under the terms of the GNU General Public License as published by
  - the Free Software Foundation; either version 3 of the License, or
  - (at your option) any later version.
  -
  - Tower is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU General Public License for more details.
  -
  - You should have received a copy of the GNU General Public License
  - along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
  -->

<template>
	<q-layout class="tw:flex tw:flex-row tw:h-full" view="hHh lpR fFf">
		<aside
			class="tw:w-16 tw:lg:w-60 tw:flex-none tw:h-screen tw:flex tw:flex-col tw:bg-sidebar tw:border-r tw:border-line"
		>
			<div
				class="tw:flex tw:items-center tw:justify-center tw:lg:justify-start tw:gap-3 tw:px-3 tw:lg:px-5 tw:pt-5 tw:pb-6"
			>
				<img
					alt=""
					class="tw:size-8 tw:flex-none"
					height="384"
					src="../assets/tower.png"
					width="384"
				/>
				<div class="tw:hidden tw:lg:block tw:leading-tight">
					<div class="tw:text-sm tw:font-semibold">Tower</div>
					<div class="tw:text-xs tw:text-secondary">Configuration server</div>
				</div>
			</div>

			<nav
				aria-label="Main"
				class="tw:flex-1 tw:min-h-0 tw:overflow-y-auto tw:flex tw:flex-col tw:px-3"
			>
				<drawer-link
					:check-reg-ex="/^\/configuration(\/)*.*/"
					icon="sym_o_settings"
					link="/configuration"
					title="Configuration"
				/>
				<drawer-link
					:check-reg-ex="/^\/deliveries/"
					icon="sym_o_local_shipping"
					link="/deliveries"
					title="Deliveries"
				/>
				<expansion-link
					:items="archiveLinks"
					icon="sym_o_archive"
					label="Archive"
				/>
				<expansion-link :items="allBases" icon="sym_o_domain" label="Bases" />
			</nav>
			<div class="tw:border-t tw:border-line tw:px-3 tw:py-3">
				<drawer-link
					v-if="hasAdminRights"
					:check-reg-ex="/^\/settings(\/)*.*/"
					icon="sym_o_tune"
					link="/settings"
					title="Settings"
				/>
				<user-link />
			</div>
		</aside>

		<q-page-container
			class="tw:flex-1 tw:min-w-0 tw:h-screen tw:bg-app tw:py-6 tw:px-4 tw:lg:px-8 tw:flex tw:flex-col"
		>
			<router-view v-slot="{ Component }">
				<transition
					enter-active-class="animated fadeIn"
					leave-active-class="animated fadeOut"
					mode="out-in"
				>
					<component :is="Component" />
				</transition>
			</router-view>
		</q-page-container>
		<path-finder />
	</q-layout>
</template>

<script lang="ts" setup>
import DrawerLink from 'components/drawer/drawerLink.vue';
import { LinkProps } from 'components/drawer/types';
import ExpansionLink from 'components/drawer/expansionLink.vue';
import { basesStore } from 'stores/bases';
import { computed, onBeforeUnmount, onMounted } from 'vue';
import PathFinder from 'components/navigator/pathFinder.vue';
import { isFinderShortcut, pathFinderStore } from 'stores/pathFinder';
import { Base } from 'components/bases/base';
import UserLink from 'components/drawer/userLink.vue';
import { userStore } from 'stores/user';

//====================================================
// Const
//====================================================
const basesSt = basesStore();
const userSt = userStore();

const archiveLinks: LinkProps[] = [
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

//====================================================
// Computed
//====================================================
/**
 * allBases
 */
const allBases = computed((): Array<LinkProps> => {
	const array: Array<LinkProps> = [];

	basesSt.getBases.forEach((el: Base) => {
		array[el.sequenceNumber] = {
			icon: el.icon,
			link: `/bases/${el.name}`,
			title: el.name,
			checkRegEx: new RegExp(`^/bases/${el.name}`),
		};
	});

	return array;
});

/**
 * hasAdminRights
 */
const hasAdminRights = computed(() => {
	return userSt.hasAdminRights;
});

// Ctrl+K, or ⌘K on a Mac, opens Find path from anywhere but a code editor
const finder = pathFinderStore();
const onKeydown = (event: KeyboardEvent) => {
	if (isFinderShortcut(event)) {
		event.preventDefault();
		finder.show();
	}
};
onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>
