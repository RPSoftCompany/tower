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
		aria-label="New constant variable"
		@keyup.esc="emit('close')"
	>
		<div
			class="tower-new-variable__grid tw:w-full tw:grid tw:grid-cols-[minmax(0,2fr)_9rem_minmax(0,3fr)] tw:gap-3 tw:items-start"
		>
			<!-- Name -->
			<q-input
				aria-required="true"
				ref="nameRef"
				:autofocus="false"
				v-model="name"
				:rules="[
					(val) =>
						!existingVariableNames.includes(val) ||
						'Variable with this name exists already',
				]"
				color="secondary"
				dense
				label="New constant variable name"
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
							:autofocus="false"
							color="secondary"
							dense
							label="New constant variable value"
						/>
					</template>
					<!-- Password -->
					<template v-if="type?.value === ConfigurationVariableType.PASSWORD">
						<q-input
							v-model="value as string"
							@keyup.enter="addIfValid"
							:autofocus="false"
							:type="passwordVisible ? 'text' : 'password'"
							color="secondary"
							dense
							label="New constant variable value"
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
							:autofocus="false"
							color="secondary"
							dense
							label="New constant variable value"
							type="number"
						/>
					</template>
					<!-- Boolean -->
					<template v-if="type?.value === ConfigurationVariableType.BOOLEAN">
						<q-btn-toggle
							v-model="value as boolean"
							:options="[
								{ label: 'True', value: true },
								{ label: 'False', value: false },
							]"
							class="tower-boolean tw:mt-[1.375rem]"
							dense
							toggle-color="secondary"
							toggle-text-color="primary"
						/>
					</template>
					<!-- Text -->
					<template v-if="type?.value === ConfigurationVariableType.TEXT">
						<q-input
							v-model="value as string"
							:autofocus="false"
							color="secondary"
							dense
							label="New constant variable value"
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
							input-debounce="0"
							label="New constant variable value"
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
							:autofocus="false"
							color="secondary"
							dense
							label="New constant variable value"
						/>
					</template>
					<!-- AWS -->
					<template v-if="type?.value === ConfigurationVariableType.AWS">
						<div class="flex tw:gap-1">
							<q-input
								v-model="value as string"
								@keyup.enter="addIfValid"
								:autofocus="false"
								color="secondary"
								class="tw:grow"
								dense
								label="New constant variable secret name"
							/>
							<q-input
								v-model="valueKey as string"
								:autofocus="false"
								class="tw:grow"
								color="secondary"
								dense
								label="New constant variable key"
							/>
						</div>
					</template>
					<!-- Azure -->
					<template v-if="type?.value === ConfigurationVariableType.AZURE">
						<div class="flex tw:gap-1">
							<q-input
								v-model="value as string"
								@keyup.enter="addIfValid"
								:autofocus="false"
								class="tw:grow"
								color="secondary"
								dense
								label="New constant variable value"
							/>
						</div>
					</template>
				</div>
				<!-- Forced -->
				<q-toggle
					v-model="forced"
					class="tw:mt-[1.375rem] tw:flex-none"
					dense
					label="Forced"
				>
					<q-tooltip :delay="300" class="tw:max-w-xs"
						>Replaces the value and type of this variable in every configuration
						below this level that defines it</q-tooltip
					>
				</q-toggle>
				<!-- Add if absent -->
				<q-toggle
					v-model="addIfAbsent"
					class="tw:mt-[1.375rem] tw:flex-none"
					dense
					label="Add if missing"
				>
					<q-tooltip :delay="300" class="tw:max-w-xs"
						>Adds this variable to every configuration below this level that
						does not define it</q-tooltip
					>
				</q-toggle>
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
						>Add new constant variable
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
//====================================================
// Data
//====================================================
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

const name: Ref<string | null> = ref(null);
const type = ref(typeOptions[0]);
const value: Ref<
	string | number | boolean | string[] | null | undefined | unknown
> = ref('');
const valueKey = ref('');
const forced = ref(true);
const addIfAbsent = ref(true);

const passwordVisible = ref(false);

const nameRef: Ref<QInput | null> = ref(null);

//====================================================
// Emits
//====================================================
const emit = defineEmits(['addNewConstantVariable', 'close']);

//====================================================
// Methods
//====================================================

/**
 * addNewVariable
 */
const addNewVariable = () => {
	emit('addNewConstantVariable', {
		name: name.value,
		type: type?.value?.value,
		value: value.value,
		valueKey: valueKey.value,
		forced: forced.value,
		addIfAbsent: addIfAbsent.value,
		isNew: true,
	});

	name.value = null;
	type.value = typeOptions[0];
	value.value = '';
	valueKey.value = '';
	forced.value = true;
	addIfAbsent.value = true;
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
watch(
	() => type?.value?.value,
	() => {
		value.value = valueConverter(
			value.value,
			type?.value?.value ?? ConfigurationVariableType.STRING,
		);
	},
);
</script>

<style scoped></style>
