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
	<!-- A saved credential is never in the browser: it can be replaced, or
	     removed where the connection works without it -->
	<div class="tower-credential">
		<div
			v-if="configured && modelValue === null"
			class="tower-credential__configured"
		>
			<q-icon
				class="tower-credential__icon"
				name="sym_o_key_off"
				size="1.125rem"
			/>
			<div class="tower-flow-text">
				<div class="tower-credential__title">{{ label }} removed</div>
				<div class="tower-pending tw:mt-0">Removed when you save</div>
			</div>
			<div class="tower-credential__actions">
				<q-btn
					:label="`Keep the ${noun}`"
					class="tower-btn-secondary"
					flat
					no-caps
					@click="emit('update:modelValue', undefined)"
				/>
			</div>
		</div>
		<div
			v-else-if="configured && !replacing"
			class="tower-credential__configured"
		>
			<q-icon
				:class="{ 'tw:text-warning': unreadable }"
				:name="unreadable ? 'sym_o_warning' : 'sym_o_key'"
				class="tower-credential__icon"
				size="1.125rem"
			/>
			<!-- Saved, but it cannot be decrypted: the connection cannot use it -->
			<div v-if="unreadable" class="tower-flow-text" role="status">
				<div class="tower-credential__title">
					{{ label }} cannot be decrypted
				</div>
				<div class="tower-credential__text">
					Enter the {{ noun }} again: the saved one cannot be used.
				</div>
			</div>
			<div v-else class="tower-flow-text">
				<div class="tower-credential__title">{{ label }} configured</div>
				<div class="tower-credential__text">{{ hiddenText }}</div>
			</div>
			<div class="tower-credential__actions">
				<q-btn
					:label="`Replace ${noun}`"
					class="tower-btn-secondary"
					flat
					no-caps
					@click="startReplace"
				/>
				<q-btn
					v-if="removable"
					:label="`Remove ${noun}`"
					class="tower-btn-secondary"
					flat
					no-caps
					@click="emit('update:modelValue', null)"
				/>
			</div>
		</div>
		<template v-else>
			<q-input
				ref="input"
				v-bind="$attrs"
				:aria-describedby="describedBy"
				:aria-label="label"
				:autogrow="multiline"
				:class="{ 'tower-credential__input--hidden': multiline && !visible }"
				:error="!!error"
				:error-message="error"
				:label="label"
				:model-value="modelValue ?? ''"
				:type="multiline ? 'textarea' : visible ? 'text' : 'password'"
				autocomplete="new-password"
				class="tower-mono-input"
				hide-bottom-space
				outlined
				spellcheck="false"
				@blur="emit('blur')"
				@update:model-value="emit('update:modelValue', String($event ?? ''))"
			>
				<template #append>
					<q-btn
						:aria-label="visible ? `Hide ${label}` : `Show ${label}`"
						:aria-pressed="visible ? 'true' : 'false'"
						:icon="visible ? 'sym_o_visibility_off' : 'sym_o_visibility'"
						flat
						padding="xs"
						@click="visible = !visible"
					/>
				</template>
			</q-input>
			<div v-if="configured" class="tower-credential__replace">
				<span v-if="modelValue" class="tower-pending tw:mt-0"
					>Replacement pending</span
				>
				<span v-else :id="noteId" class="tower-credential__text"
					>Enter the new {{ noun }}. The saved one stays until you save.</span
				>
				<q-btn
					class="tower-btn-secondary"
					flat
					label="Cancel replacement"
					no-caps
					padding="xs sm"
					@click="cancelReplace"
				/>
			</div>
		</template>
	</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, Ref, ref, useAttrs, useId, watch } from 'vue';
import { QInput } from 'quasar';

const props = defineProps<{
	// The change: undefined keeps the saved one, a text replaces it, null
	// removes it
	modelValue: string | null | undefined;
	// A credential is saved; its value is never sent to the browser
	configured: boolean;
	label: string;
	// Used in "Replace key"
	noun: string;
	hiddenText: string;
	multiline?: boolean;
	// The connection works without it
	removable?: boolean;
	// Saved, but it cannot be decrypted: it has to be entered again
	unreadable?: boolean;
	error?: string | undefined;
}>();

const emit = defineEmits(['update:modelValue', 'blur']);

// Attributes such as aria-required go to the input, not to the wrapper
defineOptions({ inheritAttrs: false });

const attrs = useAttrs();
const noteId = `tower-credential-${useId()}`;

// The help of the page, then what replacing means
const describedBy = computed(
	() =>
		[
			attrs['aria-describedby'],
			props.configured && !props.modelValue ? noteId : undefined,
		]
			.filter(Boolean)
			.join(' ') || undefined,
);

const replacing = ref(false);
const visible = ref(false);
const input: Ref<QInput | null> = ref(null);

const startReplace = async () => {
	replacing.value = true;
	visible.value = false;
	await nextTick();
	input.value?.focus();
};

const cancelReplace = () => {
	replacing.value = false;
	visible.value = false;
	// Nothing typed is kept in the page
	emit('update:modelValue', undefined);
};

// Saved, discarded, or another connection: the saved credential stays
watch(
	() => [props.modelValue, props.configured],
	([value]) => {
		if (value === undefined) {
			replacing.value = false;
			visible.value = false;
		}
	},
);
</script>
