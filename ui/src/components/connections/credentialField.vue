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
	<!-- A saved credential is not shown: it can only be replaced -->
	<div class="tower-credential">
		<div v-if="saved && !replacing" class="tower-credential__configured">
			<q-icon class="tower-credential__icon" name="sym_o_key" size="1.125rem" />
			<div class="tw:flex-1 tw:min-w-0">
				<div class="tower-credential__title">{{ label }} configured</div>
				<div class="tower-credential__text">{{ hiddenText }}</div>
			</div>
			<q-btn
				:label="`Replace ${noun}`"
				class="tower-btn-secondary"
				flat
				no-caps
				@click="startReplace"
			/>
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
				:model-value="saved ? entry : modelValue"
				:type="multiline ? 'textarea' : visible ? 'text' : 'password'"
				autocomplete="new-password"
				class="tower-mono-input"
				hide-bottom-space
				outlined
				spellcheck="false"
				@blur="emit('blur')"
				@update:model-value="update(String($event ?? ''))"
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
			<div v-if="saved" class="tower-credential__replace">
				<span v-if="modelValue !== saved" class="tower-pending tw:mt-0"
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
	modelValue: string | null | undefined;
	// The value saved now, never shown
	saved: string | null | undefined;
	label: string;
	// Used in "Replace key"
	noun: string;
	hiddenText: string;
	multiline?: boolean;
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
			props.saved && props.modelValue === props.saved ? noteId : undefined,
		]
			.filter(Boolean)
			.join(' ') || undefined,
);

const replacing = ref(false);
const entry = ref('');
const visible = ref(false);
const input: Ref<QInput | null> = ref(null);

const update = (value: string) => {
	if (props.saved) {
		entry.value = value;
		// Nothing typed yet: the saved one stays
		emit('update:modelValue', value || props.saved);
	} else {
		emit('update:modelValue', value);
	}
};

const startReplace = async () => {
	replacing.value = true;
	entry.value = '';
	visible.value = false;
	await nextTick();
	input.value?.focus();
};

const cancelReplace = () => {
	replacing.value = false;
	entry.value = '';
	emit('update:modelValue', props.saved);
};

const reset = () => {
	replacing.value = false;
	entry.value = '';
	visible.value = false;
};

// Another connection, or the replacement was saved
watch(() => props.saved, reset);

// The replacement was discarded
watch(
	() => props.modelValue,
	(value) => {
		if (value === props.saved && entry.value && entry.value !== value) {
			reset();
		}
	},
);
</script>
