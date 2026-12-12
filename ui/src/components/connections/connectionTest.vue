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
	<!-- Tests the values in the form, saved or not, and keeps the result in view -->
	<div class="tower-connection-test">
		<div class="tower-connection-test__row">
			<div class="tw:flex-1 tw:min-w-0">
				<div class="tower-connection-test__title">Test connection</div>
				<div class="tower-connection-test__text">{{ description }}</div>
			</div>
			<q-btn
				:disable="testing || !!blockedText"
				:loading="testing"
				class="tower-btn-secondary"
				flat
				icon="sym_o_cable"
				label="Test connection"
				no-caps
				@click="test"
			/>
		</div>
		<div v-if="blockedText" class="tower-connection-test__text">
			{{ blockedText }}
		</div>

		<div aria-live="polite" class="tower-connection-test__live">
			<div v-if="testing" class="tower-connection-result">
				<q-spinner class="tower-connection-result__icon" size="1.125rem" />
				<div class="tower-connection-result__title">Testing connection…</div>
			</div>
			<div
				v-else-if="result"
				:class="{
					'tower-connection-result--ok': result.ok && !outdated,
					'tower-connection-result--failed': !result.ok && !outdated,
				}"
				class="tower-connection-result"
			>
				<q-icon
					:name="
						outdated
							? 'sym_o_history'
							: result.ok
								? 'sym_o_check_circle'
								: 'sym_o_error'
					"
					class="tower-connection-result__icon"
					size="1.125rem"
				/>
				<div class="tw:min-w-0">
					<div class="tower-connection-result__title">
						{{
							outdated
								? 'Result out of date'
								: result.ok
									? (successTitle ?? 'Connection successful')
									: 'Connection failed'
						}}
					</div>
					<div class="tower-connection-result__text">
						<template v-if="outdated">
							The connection settings changed after the last test. Test again to
							check the current ones.
						</template>
						<template v-else>{{ result.message }}</template>
					</div>
					<div
						v-if="result.ok && !outdated && successNote"
						class="tower-connection-result__note"
					>
						<q-icon name="sym_o_info" size="0.875rem" />
						<span>{{ successNote }}</span>
					</div>
					<div class="tower-connection-result__time">
						Tested at {{ result.time }}
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, Ref, ref } from 'vue';
import { AxiosError } from 'axios';
import { towerAxios } from 'boot/axios';

const props = defineProps<{
	// The connection type the backend tests: LDAP, Vault, SCP…
	type: string;
	// The values sent, as in the form
	payload: object;
	// The values the test depends on: changing them makes a result out of date
	relevant: Array<unknown>;
	description: string;
	successText: string;
	// Why testing is not possible now, if it is not
	blockedText?: string | undefined;
	// Shown with a success, for what the test does not check
	successTitle?: string | undefined;
	successNote?: string | undefined;
}>();

interface Result {
	ok: boolean;
	message: string;
	time: string;
	key: string;
}

const testing = ref(false);
const result: Ref<Result | null> = ref(null);
let request = 0;

// Kept only in this page, to tell whether the result still applies
const keyOf = () => JSON.stringify(props.relevant);
const outdated = computed(() => !!result.value && result.value.key !== keyOf());

const test = async () => {
	if (testing.value) {
		return;
	}
	const id = ++request;
	const key = keyOf();
	testing.value = true;

	let next: Omit<Result, 'time'>;
	try {
		await towerAxios.post(
			`/connections/testConnection?type=${encodeURIComponent(props.type)}`,
			props.payload,
		);
		next = { ok: true, message: props.successText, key };
	} catch (e) {
		const data = (e as AxiosError).response?.data as
			{ message?: string; error?: { message?: string } } | undefined;
		next = {
			ok: false,
			message:
				data?.message ??
				data?.error?.message ??
				(e as AxiosError).message ??
				'The connection could not be tested.',
			key,
		};
	}

	// A newer test wins
	if (id === request) {
		result.value = {
			...next,
			time: new Date().toLocaleTimeString([], {
				hour: '2-digit',
				minute: '2-digit',
				second: '2-digit',
			}),
		};
		testing.value = false;
	}
};
</script>
