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
	<!-- Asks for the local administrator password before a protected change.
	     What is being edited stays in the page behind it. -->
	<q-dialog
		:model-value="open"
		:persistent="checking"
		aria-labelledby="verify-admin"
		@update:model-value="cancel"
	>
		<q-card class="tw:w-120 tw:max-w-full">
			<form @submit.prevent="verify">
				<q-card-section>
					<h2 id="verify-admin" class="text-h6">Confirm your identity</h2>
					<p>
						Enter your local administrator password to continue. Your edits will
						stay here.
					</p>
					<password-field
						v-model="password"
						autofocus
						stack-label
						autocomplete="current-password"
						label="Administrator password"
						aria-label="Administrator password"
					/>
					<div v-if="denied" role="alert">
						Verification failed. Check your password and that you signed in as a
						local administrator.
					</div>
				</q-card-section>
				<q-card-actions align="right"
					><q-btn
						flat
						label="Cancel"
						no-caps
						:disable="checking"
						@click="cancel" /><q-btn
						type="submit"
						class="tw:bg-action"
						flat
						label="Continue"
						no-caps
						:loading="checking"
						:disable="!password"
				/></q-card-actions>
			</form>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, ref } from 'vue';
import { isAxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import PasswordField from 'components/basic/passwordField.vue';
import { providerApi } from './providers';

interface Hooks {
	// Runs on Continue, in the user's click; false stops
	before?: () => boolean;
	// The password was refused
	refused?: () => void;
}

const open = ref(false);
const checking = ref(false);
const denied = ref(false);
const password = ref('');
let hooks: Hooks = {};
let settle: ((verified: boolean) => void) | undefined;

const finish = (verified: boolean) => {
	password.value = '';
	open.value = false;
	settle?.(verified);
	settle = undefined;
};
const cancel = () => finish(false);

const verify = async () => {
	if (checking.value || !password.value || (hooks.before && !hooks.before())) {
		return;
	}

	checking.value = true;
	try {
		// A wrong password is not the end of the session
		const request = towerAxios.post(
			`${providerApi}/reauthenticate`,
			{ password: password.value },
			{ validateStatus: (s) => s === 200 || s === 401 },
		);
		password.value = '';
		if ((await request).status !== 200) throw new Error();
		finish(true);
	} catch {
		denied.value = true;
		hooks.refused?.();
	} finally {
		checking.value = false;
	}
};

/**
 * Sends a protected change, again once after the password when Tower needs a
 * recent one. Returns false when the administrator cancels.
 */
const run = async (submit: () => Promise<unknown>, next: Hooks = {}) => {
	try {
		await submit();
	} catch (error) {
		if (!isAxiosError(error) || error.response?.status !== 403) throw error;
		next.refused?.();
		hooks = next;
		denied.value = false;
		open.value = true;
		const verified = await new Promise<boolean>((resolve) => {
			settle = resolve;
		});
		if (!verified) return false;
		await submit();
	}
	return true;
};

onBeforeUnmount(cancel);
defineExpose({ run });
</script>
