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
	<router-view v-slot="{ Component }">
		<unsaved-switch-dialog
			v-model="showDialog"
			:can-save="canSave"
			:current="currentText"
			:next="nextText"
			:show-save="!!navigationSt.editor"
			@discard="discard"
			@save="save"
		/>
		<transition
			enter-active-class="animated fadeIn"
			leave-active-class="animated fadeOut"
		>
			<component :is="Component" />
		</transition>
	</router-view>
</template>

<script lang="ts" setup>
import { navigationStore, PendingNavigation } from 'stores/navigation';
import UnsavedSwitchDialog from 'components/settings/unsavedSwitchDialog.vue';
import { computed, onBeforeMount, onBeforeUnmount, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useRouter } from 'vue-router';
import { applyAppearance } from 'components/basic/appearance';

// Initialize the navigation store
const navigationSt = navigationStore();
// Initialize the Vue Router
const router = useRouter();
const $q = useQuasar();

// Dark, unless the user has chosen otherwise
onBeforeMount(() => applyAppearance($q));

/**
 * Computed property to control the visibility of the "Unsaved changes" dialog.
 * It uses the `getShowDialog` getter from the navigation store.
 */
const showDialog = computed({
	get: () => navigationSt.getShowDialog,
	set: (value: boolean) => {
		// Closed: with Keep editing nothing changes
		if (!value) {
			navigationSt.closeNavigationDialog();
		}
	},
});

const currentText = computed(() => navigationSt.editor?.label() || 'this page');
const nextText = computed(() => navigationSt.pending?.next ?? 'another page');
const canSave = computed(() => !!navigationSt.editor?.canSave());

const proceed = async (pending: PendingNavigation | null) => {
	navigationSt.pending = null;
	navigationSt.allowNavigation();
	navigationSt.closeNavigationDialog();
	if (pending?.run) {
		pending.run();
	} else if (pending?.route) {
		await router.push(pending.route);
	}
};

const discard = () => proceed(navigationSt.pending);

// Reloading, closing the tab or leaving Tower: the browser asks, only while
// there are unsaved changes
const onBeforeUnload = (event: BeforeUnloadEvent) => {
	event.preventDefault();
	// Older browsers ask only with a value
	event.returnValue = '';
};
watch(
	() => navigationSt.canNavigate,
	(can) => {
		if (can) window.removeEventListener('beforeunload', onBeforeUnload);
		else window.addEventListener('beforeunload', onBeforeUnload);
	},
	{ immediate: true },
);
onBeforeUnmount(() =>
	window.removeEventListener('beforeunload', onBeforeUnload),
);

// When saving fails, the changes and what is shown stay, with the error the
// editor shows
const save = async () => {
	const pending = navigationSt.pending;
	if ((await navigationSt.editor?.save()) === true) {
		await proceed(pending);
	}
};
</script>
