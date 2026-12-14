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
		<auth-message v-if="message" v-bind="message" />

		<form
			class="tower-auth__form"
			method="post"
			novalidate
			@submit.prevent="changePassword"
		>
			<password-field
				ref="newField"
				v-model="newPassword"
				:error="!!newError"
				:error-message="newError"
				aria-required="true"
				autocomplete="new-password"
				autofocus
				label="New password"
				name="new-password"
			/>
			<password-field
				ref="againField"
				v-model="newPasswordAgain"
				:error="!!againError"
				:error-message="againError"
				aria-required="true"
				autocomplete="new-password"
				label="Confirm new password"
				name="confirm-password"
			/>
			<q-btn
				:aria-disabled="saving"
				class="tw:bg-action tower-btn-large tower-auth__submit"
				flat
				no-caps
				type="submit"
			>
				<q-spinner v-if="saving" aria-hidden="true" class="tw:mr-2" />
				{{ saving ? 'Changing password…' : 'Change password' }}
			</q-btn>
			<span aria-live="polite" class="tw:sr-only">{{
				saving ? 'Changing password…' : ''
			}}</span>
		</form>
	</auth-panel>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { AxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import AuthPanel from 'components/basic/authPanel.vue';
import AuthMessage from 'components/basic/authMessage.vue';
import PasswordField from 'components/basic/passwordField.vue';
import {
	AuthMessage as Message,
	connectionFailureOf,
} from 'components/basic/authMessage';

/**
 * A new password, chosen by a new user after signing in, or when an
 * administrator asks for it. The passwords stay in the fields only.
 */

const router = useRouter();

const newPassword = ref('');
const newPasswordAgain = ref('');
const newError = ref('');
const againError = ref('');
const saving = ref(false);
const message = ref<Message | null>(null);
const newField = ref<InstanceType<typeof PasswordField> | null>(null);
const againField = ref<InstanceType<typeof PasswordField> | null>(null);

watch(newPassword, () => (newError.value = ''));
watch(newPasswordAgain, () => (againError.value = ''));

// The server's own texts of a refused password, shown as they are
const messageOf = (error: unknown) => {
	const text = (error as AxiosError<{ message?: unknown }>).response?.data
		?.message;
	return typeof text === 'string' && text.startsWith('The password')
		? text
		: 'This password cannot be used.';
};

const changePassword = async () => {
	if (saving.value) {
		return;
	}
	newError.value = newPassword.value === '' ? 'Enter a new password' : '';
	againError.value =
		newPasswordAgain.value === ''
			? 'Enter the new password again'
			: newPasswordAgain.value !== newPassword.value
				? 'The passwords do not match'
				: '';
	if (newError.value) {
		newField.value?.focus();
		return;
	}
	if (againError.value) {
		againField.value?.focus();
		return;
	}

	saving.value = true;
	message.value = null;
	try {
		// Sent as typed, never trimmed
		await towerAxios.post('/members/changeUserPassword', {
			newPassword: newPassword.value,
		});
		newPassword.value = '';
		newPasswordAgain.value = '';
		await router.push({ name: 'Login', query: { reason: 'passwordChanged' } });
	} catch (error) {
		// A 401 has already opened the sign-in page
		if ((error as AxiosError).response?.status === 401) {
			return;
		}
		const connection = connectionFailureOf(error);
		if (connection) {
			message.value = connection;
			return;
		}
		newError.value = messageOf(error);
		newPasswordAgain.value = '';
		newField.value?.focus();
	} finally {
		saving.value = false;
	}
};
</script>
