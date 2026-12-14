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
	<auth-panel v-if="!checked" title="Connecting to Tower…">
		<div class="tower-auth__waiting" role="status">
			<q-spinner aria-hidden="true" size="1.25rem" />
			<span>Waiting for the server…</span>
		</div>
	</auth-panel>
	<auth-panel
		v-else-if="!navigationSt.available"
		description="The server is starting or is not available. This page will open Tower as soon as it is ready."
		title="Cannot connect to Tower"
	>
		<div class="tower-auth__waiting" role="status">
			<q-spinner aria-hidden="true" size="1.25rem" />
			<span>Trying again every few seconds…</span>
		</div>
	</auth-panel>
	<auth-panel
		v-else
		description="The server has no valid master key. Set TOWER_MASTER_KEY, the key this database was created with, and restart Tower."
		title="Tower is not configured"
	>
		<q-btn
			class="tower-btn-secondary tower-btn-large tw:w-full"
			flat
			label="Try again"
			no-caps
			@click="check"
		/>
	</auth-panel>
</template>

<script lang="ts" setup>
import AuthPanel from 'components/basic/authPanel.vue';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { towerAxios } from 'boot/axios';
import { internalPath, navigationStore } from 'stores/navigation';

//====================================================
// Const
//====================================================
const router = useRouter();
const navigationSt = navigationStore();

//====================================================
// Data
//====================================================
const checked = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let active = true;

//====================================================
// Lifecycle
//====================================================
onMounted(() => check());

onBeforeUnmount(() => {
	active = false;
	clearTimeout(timer);
});

//====================================================
// Methods
//====================================================
/**
 * Opens Tower when it is ready. Repeated until the server is available.
 * Keys are provisioned with the server, never from this page.
 */
const check = async () => {
	await navigationSt.getInitialization(towerAxios);

	if (!active) {
		return;
	}

	checked.value = true;

	if (navigationSt.initialized) {
		const redirect = router.currentRoute.value.query.redirect;
		// Only a page of Tower
		await router.replace(internalPath(redirect) ?? '/');
	} else if (!navigationSt.available) {
		timer = setTimeout(check, 3000);
	}
};
</script>
