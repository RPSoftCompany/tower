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

<!-- The value of a password: a saved one is revealed on request, never
     loaded with the page; a new one is typed -->
<template>
	<div
		v-if="saved"
		:aria-label="label"
		class="tower-readonly-value tower-password-saved"
		role="group"
	>
		<template v-if="unreadable">
			<q-badge
				class="tower-password-unreadable"
				color="negative"
				label="Cannot be decrypted"
				outline
			>
				<q-tooltip :delay="300" class="tw:max-w-xs"
					>The saved value cannot be decrypted. Enter a new value or remove the
					variable to save.</q-tooltip
				>
			</q-badge>
		</template>
		<template v-else>
			<span class="tower-readonly-value__text tower-mono">{{
				revealed ?? '••••••••'
			}}</span>
			<q-btn
				:aria-label="revealed === null ? 'Show value' : 'Hide value'"
				:icon="revealed === null ? 'sym_o_visibility' : 'sym_o_visibility_off'"
				:loading="revealing"
				flat
				padding="xs"
				@click="toggleReveal"
			/>
		</template>
		<q-btn
			v-if="!readonly"
			:aria-label="`Replace the value of ${name}`"
			class="tower-btn-secondary"
			flat
			label="Replace"
			no-caps
			padding="xs sm"
			@click="replace"
		/>
	</div>
	<q-input
		v-else
		ref="input"
		:aria-label="label"
		:debounce="300"
		:disable="readonly"
		:error="!!shownError"
		:error-message="shownError"
		:hide-bottom-space="true"
		:model-value="modelValue ?? ''"
		:type="visible ? 'text' : 'password'"
		autocomplete="off"
		class="tower-password-field"
		color="secondary"
		dense
		@update:model-value="(value) => emit('update:modelValue', `${value ?? ''}`)"
	>
		<template #append>
			<q-btn
				:aria-label="visible ? 'Hide value' : 'Show value'"
				:icon="visible ? 'sym_o_visibility_off' : 'sym_o_visibility'"
				flat
				padding="xs"
				@click="visible = !visible"
			/>
			<q-btn
				v-if="source && !readonly"
				:aria-label="`Keep the saved value of ${name}`"
				flat
				icon="sym_o_undo"
				padding="xs"
				@click="keep"
			>
				<q-tooltip :delay="300">Keep saved password</q-tooltip>
			</q-btn>
		</template>
	</q-input>
</template>

<script lang="ts" setup>
import {
	computed,
	nextTick,
	onBeforeUnmount,
	ref,
	useTemplateRef,
	watch,
} from 'vue';
import { useQuasar } from 'quasar';
import {
	PasswordSource,
	REQUIRED,
	UNREADABLE,
} from 'components/configuration/passwords';
import { revealPassword } from 'components/configuration/revealPassword';

const props = defineProps<{
	name: string;
	// The new value, or undefined to keep the saved one
	modelValue?: string | undefined;
	source?: PasswordSource | undefined;
	// Where the value shown is saved, when it is not the variable's own
	revealSource?: PasswordSource | undefined;
	valueState?: string | undefined;
	readonly?: boolean | undefined;
	error?: string | undefined;
}>();

const emit = defineEmits(['update:modelValue', 'unreadable']);

const $q = useQuasar();
const input = useTemplateRef<{ focus: () => void }>('input');

const visible = ref(false);
const revealed = ref<string | null>(null);
const revealing = ref(false);
const revealUnreadable = ref(false);

const label = computed(() => `Value of ${props.name}`);
const shownSource = computed(() => props.revealSource ?? props.source);
const saved = computed(
	() => props.modelValue === undefined && !!shownSource.value,
);
// Imported without a value, and none is saved
const shownError = computed(
	() =>
		props.error ||
		(props.modelValue === undefined && props.valueState === REQUIRED
			? 'Enter a value: the file had none'
			: ''),
);
const unreadable = computed(
	() =>
		!props.revealSource &&
		(props.valueState === UNREADABLE || revealUnreadable.value),
);

let activeReveal: AbortController | undefined;

const forgetReveal = () => {
	activeReveal?.abort();
	activeReveal = undefined;
	visible.value = false;
	revealed.value = null;
	revealUnreadable.value = false;
	revealing.value = false;
};

const toggleReveal = async () => {
	if (revealed.value !== null) {
		revealed.value = null;
		return;
	}

	const source = shownSource.value;
	if (!source || !saved.value || activeReveal) {
		return;
	}

	const request = new AbortController();
	activeReveal = request;
	revealing.value = true;
	try {
		const value = await revealPassword(source, request.signal);
		if (activeReveal === request) {
			revealed.value = value;
		}
	} catch (e: any) {
		if (activeReveal !== request) {
			return;
		}
		if (e?.response?.status === 409) {
			revealUnreadable.value = true;
			emit('unreadable');
		}
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message:
				e?.response?.status === 409
					? `The saved value of ${props.name} cannot be decrypted`
					: `The value of ${props.name} cannot be shown`,
		});
	} finally {
		if (activeReveal === request) {
			activeReveal = undefined;
			revealing.value = false;
		}
	}
};

const replace = async () => {
	forgetReveal();
	emit('update:modelValue', '');
	await nextTick();
	input.value?.focus();
};

const keep = () => {
	visible.value = false;
	emit('update:modelValue', undefined);
};

// A request can settle after its editor or its saved source has changed.
// Clear its identity before another editor can use the result.
watch([shownSource, saved, () => props.name], forgetReveal, { flush: 'sync' });
onBeforeUnmount(forgetReveal);
</script>
