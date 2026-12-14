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
	<!-- Back from the provider: the session is checked, then Tower opens -->
	<auth-panel
		description="Checking your account with Tower."
		title="Signing in…"
	>
		<div class="tower-auth__waiting" role="status">
			<q-spinner aria-hidden="true" size="1.25rem" />
			<span>Signing in with single sign-on…</span>
		</div>
	</auth-panel>
</template>

<script setup lang="ts">
import AuthPanel from 'components/basic/authPanel.vue';
import { onBeforeMount } from 'vue';
import { towerAxios } from 'boot/axios';
import { userStore } from 'stores/user';
import { useRouter } from 'vue-router';

const userSt = userStore();
const router = useRouter();

onBeforeMount(async () => {
	if (userSt) {
		userSt.$reset();
	}

	try {
		const status = await userSt.restore(towerAxios);

		if (!userSt.isLoggedIn) {
			// New users have no groups yet
			await router.push(
				status === 403
					? '/insufficientPermissions?reason=noAccess'
					: '/login?ssoError=failed',
			);
			return;
		}

		await router.push('/configuration');
	} catch (e) {
		await router.push('/insufficientPermissions');
	}
});
</script>
