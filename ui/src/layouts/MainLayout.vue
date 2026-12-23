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
	<q-layout
		:class="{
			'tower-shell--mobile': mobile,
			'tower-shell--scroll': pageScrolls,
		}"
		class="tower-shell tw:flex tw:flex-row tw:h-full"
		view="hHh lpR fFf"
	>
		<!-- Below 768 px: a header, and the navigation in a drawer -->
		<header v-if="mobile" class="tower-mobile-header">
			<q-btn
				ref="menuButton"
				:aria-expanded="drawer ? 'true' : 'false'"
				aria-controls="tower-navigation-drawer"
				aria-haspopup="dialog"
				aria-label="Open navigation"
				class="tower-mobile-header__menu"
				flat
				icon="sym_o_menu"
				@click="drawer = true"
			/>
			<router-link
				aria-label="Tower, configuration"
				class="tower-mobile-header__brand"
				to="/configuration"
			>
				<tower-logo class="tw:size-6 tw:flex-none" />
				<span>Tower</span>
			</router-link>
		</header>
		<q-dialog
			v-if="mobile"
			v-model="drawer"
			position="left"
			transition-duration="200"
			@hide="drawerHidden"
			@show="drawerShown"
		>
			<div
				id="tower-navigation-drawer"
				aria-label="Navigation"
				class="tower-navigation-drawer"
				role="dialog"
			>
				<div class="tower-navigation-drawer__head">
					<tower-logo class="tw:size-8 tw:flex-none" />
					<div class="tw:flex-1 tw:leading-tight">
						<div class="tw:text-sm tw:font-semibold">Tower</div>
						<div class="tw:text-xs tw:text-secondary">Configuration server</div>
					</div>
					<q-btn
						v-close-popup
						aria-label="Close navigation"
						flat
						icon="sym_o_close"
						round
					/>
				</div>
				<main-navigation labels @navigate="drawer = false" />
			</div>
		</q-dialog>

		<aside
			v-else
			class="tower-sidebar tw:w-16 tw:xl:w-60 tw:flex-none tw:h-screen tw:flex tw:flex-col tw:bg-sidebar tw:border-r tw:border-line"
		>
			<div
				class="tw:flex tw:items-center tw:justify-center tw:xl:justify-start tw:gap-3 tw:px-3 tw:xl:px-5 tw:pt-5 tw:pb-6"
			>
				<tower-logo class="tw:size-8 tw:flex-none" />
				<div class="tw:hidden tw:xl:block tw:leading-tight">
					<div class="tw:text-sm tw:font-semibold">Tower</div>
					<div class="tw:text-xs tw:text-secondary">Configuration server</div>
				</div>
			</div>
			<main-navigation />
		</aside>

		<!-- Always here, so that a change of the window keeps what is edited -->
		<q-page-container
			class="tw:flex-1 tw:min-w-0 tw:h-screen tw:bg-app tw:py-6 tw:px-4 tw:xl:px-8 tw:flex tw:flex-col"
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
import TowerLogo from 'components/basic/towerLogo.vue';
import MainNavigation from 'components/drawer/mainNavigation.vue';
import {
	computed,
	nextTick,
	onBeforeUnmount,
	onMounted,
	ref,
	watch,
	watchEffect,
} from 'vue';
import PathFinder from 'components/navigator/pathFinder.vue';
import { isFinderShortcut, pathFinderStore } from 'stores/pathFinder';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';

const $q = useQuasar();
const route = useRoute();
const router = useRouter();

//====================================================
// Small windows
//====================================================
// Header and drawer instead of the sidebar
const mobile = computed(() => $q.screen.width < 768);
// The page scrolls as a whole, not its panels: there is too little room for
// panels that scroll on their own
const pageScrolls = computed(() => mobile.value || $q.screen.height < 500);
// Also #q-app, which limits the height to the window otherwise
watchEffect(() =>
	document.documentElement.classList.toggle(
		'tower-page-scrolls',
		pageScrolls.value,
	),
);
onBeforeUnmount(() =>
	document.documentElement.classList.remove('tower-page-scrolls'),
);

const drawer = ref(false);
const menuButton = ref<{ $el: HTMLElement } | null>(null);

// Choosing a page closes it, and so does a wider window
watch(
	() => route.fullPath,
	() => (drawer.value = false),
);
watch(mobile, (current) => {
	if (!current) drawer.value = false;
});

// The focus goes to the page shown, or the first link
const drawerShown = () => {
	const drawerElement = document.getElementById('tower-navigation-drawer');
	const target =
		drawerElement?.querySelector<HTMLElement>('[aria-current="page"]') ??
		drawerElement?.querySelector<HTMLElement>('nav a[href]');
	target?.focus();
};

// The focus returns to the menu button, unless a page was chosen
const drawerHidden = async () => {
	await nextTick();
	if (
		mobile.value &&
		(!document.activeElement || document.activeElement === document.body)
	) {
		menuButton.value?.$el.focus();
	}
};

// Back closes the drawer instead of leaving the page. The history tells
// that a change comes from Back or Forward before the guards run
let fromHistory = false;
const removeHistoryListener = router.options.history.listen(() => {
	fromHistory = true;
});
const removeBackGuard = router.beforeEach(() => {
	const back = fromHistory;
	fromHistory = false;
	if (back && drawer.value) {
		drawer.value = false;
		return false;
	}
	return true;
});
// Also when another guard stopped it
const removeReset = router.afterEach(() => {
	fromHistory = false;
});
onBeforeUnmount(() => {
	removeHistoryListener();
	removeBackGuard();
	removeReset();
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
