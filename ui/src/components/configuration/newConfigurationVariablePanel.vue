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
	<div
		ref="root"
		class="tower-new-variable tw:p-3 tw:mb-2 tw:rounded-lg tw:border tw:border-line tw:bg-subtle"
		role="group"
		aria-label="New variable"
		@keyup.esc="emit('close')"
	>
		<div
			class="tower-new-variable__grid tw:w-full tw:grid tw:grid-cols-[minmax(0,2fr)_9rem_minmax(0,3fr)] tw:gap-3 tw:items-start"
		>
			<!-- Name -->
			<q-input
				aria-required="true"
				ref="nameRef"
				v-model="name"
				@keyup.enter="addIfValid"
				:rules="[
					(val) =>
						!existingVariableNames?.includes(val) ||
						'Variable with this name already exists in the configuration',
				]"
				color="secondary"
				dense
				label="New variable name"
				:autofocus="false"
			/>
			<!-- Type -->
			<type-select
				v-model="type"
				:standard="true"
				:withLabel="true"
			></type-select>
			<!-- value -->
			<div class="tower-new-variable__line tw:flex tw:items-start tw:gap-2">
				<div class="tower-new-variable__value tw:grow tw:min-w-0">
					<!-- String -->
					<template v-if="type?.value === ConfigurationVariableType.STRING">
						<q-input
							v-model="value as string"
							@keyup.enter="addIfValid"
							color="secondary"
							dense
							:autofocus="false"
							label="New variable value"
						/>
					</template>
					<!-- Password -->
					<template v-if="type?.value === ConfigurationVariableType.PASSWORD">
						<q-input
							v-model="value as string"
							@keyup.enter="addIfValid"
							:type="passwordVisible ? 'text' : 'password'"
							color="secondary"
							dense
							:autofocus="false"
							label="New variable value"
						>
							<template #append>
								<q-btn
									:aria-label="passwordVisible ? 'Hide value' : 'Show value'"
									:icon="
										passwordVisible
											? 'sym_o_visibility_off'
											: 'sym_o_visibility'
									"
									flat
									padding="sm"
									@click="passwordVisible = !passwordVisible"
								></q-btn>
							</template>
						</q-input>
					</template>
					<!-- Number -->
					<template v-if="type?.value === ConfigurationVariableType.NUMBER">
						<q-input
							v-model="value as number"
							@keyup.enter="addIfValid"
							color="secondary"
							:autofocus="false"
							dense
							label="New variable value"
							type="number"
						/>
					</template>
					<!-- Boolean -->
					<template v-if="type?.value === ConfigurationVariableType.BOOLEAN">
						<q-btn-toggle
							v-model="value"
							:options="[
								{ label: 'True', value: true },
								{ label: 'False', value: false },
							]"
							class="tower-boolean tw:mt-[1.375rem]"
							dense
							toggle-text-color="primary"
							toggle-color="secondary"
						/>
					</template>
					<!-- Text -->
					<template v-if="type?.value === ConfigurationVariableType.TEXT">
						<q-input
							v-model="value as string"
							color="secondary"
							:autofocus="false"
							dense
							label="New variable value"
							type="textarea"
						/>
					</template>
					<!-- List -->
					<template v-if="type?.value === ConfigurationVariableType.LIST">
						<q-select
							v-model="value as Array<string>"
							color="secondary"
							dense
							hide-dropdown-icon
							:hide-bottom-space="true"
							label="New variable value"
							multiple
							new-value-mode="add"
							use-chips
							use-input
						/>
					</template>
					<!-- Vault -->
					<template v-if="type?.value === ConfigurationVariableType.VAULT">
						<q-input
							v-model="value as string"
							@keyup.enter="addIfValid"
							color="secondary"
							:autofocus="false"
							dense
							label="New variable value"
						/>
					</template>
					<!-- AWS -->
					<template v-if="type?.value === ConfigurationVariableType.AWS">
						<div class="flex tw:gap-1">
							<q-input
								v-model="value as string"
								@keyup.enter="addIfValid"
								color="secondary"
								:autofocus="false"
								class="tw:grow"
								dense
								label="New variable secret name"
							/>
							<q-input
								v-model="valueKey"
								:autofocus="false"
								class="tw:grow"
								color="secondary"
								dense
								label="New variable key"
							/>
						</div>
					</template>
					<!-- Azure -->
					<template v-if="type?.value === ConfigurationVariableType.AZURE">
						<div class="flex tw:gap-1">
							<q-input
								v-model="value as string"
								@keyup.enter="addIfValid"
								color="secondary"
								:autofocus="false"
								class="tw:grow"
								dense
								label="New variable secret name"
							/>
						</div>
					</template>
				</div>
				<!-- add variable -->
				<q-btn
					:disable="!name || nameRef?.hasError"
					flat
					icon="sym_o_add"
					class="tower-btn-secondary tw:mt-[1.375rem] tw:flex-none"
					label="Add"
					@click="addIfValid"
				>
					<q-tooltip v-if="name && !nameRef?.hasError"
						>Add new configuration variable
					</q-tooltip>
				</q-btn>
				<q-btn
					v-if="closable"
					aria-label="Close"
					class="tw:mt-[1.375rem] tw:flex-none"
					flat
					icon="sym_o_close"
					padding="xs"
					@click="emit('close')"
				>
					<q-tooltip :delay="500">Close</q-tooltip>
				</q-btn>
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import {
	ConfigurationVariableType,
	typeOptions,
	valueConverter,
} from 'components/constantVariables/constantVariable';
import { Ref, ref, watch } from 'vue';
import TypeSelect from 'components/basic/typeSelect.vue';
import { QInput } from 'quasar';

//====================================================
// Props
//====================================================
withDefaults(
	defineProps<{
		existingVariableNames?: Array<string>;
		closable?: boolean;
	}>(),
	{
		closable: true,
		existingVariableNames: () => [],
	},
);

/**
 * Reactive variable to store the name of the new variable.
 * @type {Ref<string | null>}
 */
const name: Ref<string | null> = ref(null);
/**
 * Reactive variable to store the selected type of the new variable, initialized to the first option.
 * @type {Ref<any>}
 */
const type = ref(typeOptions[0]);
/**
 * Reactive variable to store the value of the new variable. Its type can vary based on `ConfigurationVariableType`.
 * @type {Ref<string | number | boolean | string[] | null | undefined | unknown>}
 */
const value: Ref<
	string | number | boolean | string[] | null | undefined | unknown
> = ref('');
/**
 * Reactive variable to store the key for the new variable, used specifically for AWS secret values.
 * @type {Ref<string>}
 */
const valueKey = ref('');

/**
 * Reactive variable to control the visibility of the password input field.
 * @type {Ref<boolean>}
 */
const passwordVisible = ref(false);

/**
 * Reference to the QInput component for the name field, used to access its properties like `hasError`.
 * @type {Ref<QInput | null>}
 */
const nameRef: Ref<QInput | null> = ref(null);

//====================================================
// Emits
//====================================================
const emit = defineEmits(['addNewVariable', 'close']);

//====================================================
// Methods
//====================================================

/**
 * Adds a new configuration variable by emitting an event with the variable's details.
 * Resets the form fields after emission.
 */
const addNewVariable = () => {
	emit('addNewVariable', {
		name: name.value,
		type: type?.value?.value,
		value: value.value,
		valueKey: valueKey.value,
	});

	name.value = null;
	type.value = typeOptions[0];
	value.value = '';
	valueKey.value = '';
};

/**
 * Adds the variable when its name is filled in and valid (Enter key)
 */
const addIfValid = () => {
	if (name.value && !nameRef.value?.hasError) {
		addNewVariable();
		nameRef.value?.focus();
	}
};

/**
 * Moves the focus to the name field
 */
const root: Ref<HTMLElement | null> = ref(null);

/**
 * Focuses the name, the whole panel in view: on a phone it opens below the
 * part of the page shown, and the field's own focus does not scroll
 */
const focus = () => {
	nameRef.value?.focus();
	// After whatever the focus scrolled, in the next frame
	requestAnimationFrame(() => root.value?.scrollIntoView({ block: 'nearest' }));
};

defineExpose({
	focus,
});

//====================================================
// Watch
//====================================================
/**
 * Watches for changes in the `type` variable.
 * When the type changes, it converts the `value` to the appropriate type
 * using the `valueConverter` function.
 * The `immediate: true` option ensures the watcher runs immediately on component mount.
 */
watch(
	type,
	() => {
		value.value = valueConverter(
			value.value,
			type?.value?.value ?? ConfigurationVariableType.STRING,
		);
	},
	{
		immediate: true,
	},
);
</script>

<style scoped></style>
