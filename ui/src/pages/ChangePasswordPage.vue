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
	<auth-panel
		description="Choose a new password for your account."
		title="Change password"
	>
		<q-form
			autofocus
			class="tw:flex tw:flex-col"
			greedy
			@submit="changePasswordMethod"
		>
			<q-input
				aria-required="true"
				v-model="newPassword"
				:rules="[
					(val) =>
						(val && val.length > 0) || 'Please provide your new password',
				]"
				autocomplete="new-password"
				label="New password"
				lazy-rules
				type="password"
			/>
			<q-input
				aria-required="true"
				v-model="newPasswordAgain"
				:debounce="300"
				:rules="[
					(val) =>
						(val && val.length > 0) || 'Please type in your new password again',
					(val) => val === newPassword || 'Passwords don\'t match',
				]"
				autocomplete="new-password"
				label="Confirm password"
				lazy-rules
				type="password"
			/>
			<q-btn
				:disable="
					!newPassword ||
					(!newPasswordAgain && newPasswordAgain !== newPassword)
				"
				:loading="loading"
				class="tw:bg-action tw:mt-2 tower-btn-large"
				flat
				label="Change password"
				type="submit"
			/>
		</q-form>
	</auth-panel>
</template>

<script lang="ts" setup>
import AuthPanel from 'components/basic/authPanel.vue';
import { ref } from 'vue';
import { towerAxios } from 'boot/axios';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';

const router = useRouter();
const $q = useQuasar();

const newPassword = ref('');
const newPasswordAgain = ref('');

const loading = ref(false);

const changePasswordMethod = async () => {
	const response = await towerAxios.post('/members/changeUserPassword', {
		newPassword: newPassword.value,
	});

	if (response.status === 204) {
		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'Password changed successfully',
		});
		await router.push({ name: 'Login' });
	} else {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error changing password',
		});
	}
};
</script>

<style scoped></style>
