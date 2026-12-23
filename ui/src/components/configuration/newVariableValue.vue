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
	<!-- The type of a new variable, and its value -->
	<div class="tower-new-variable__value">
		<type-select v-model="type" :standard="true" :with-label="true" />
		<q-btn-toggle
			v-if="type.value === ConfigurationVariableType.BOOLEAN"
			v-model="value"
			:options="[
				{ label: 'True', value: true },
				{ label: 'False', value: false },
			]"
			aria-label="Value"
			class="tower-boolean"
			dense
			toggle-color="secondary"
			toggle-text-color="primary"
		/>
		<q-select
			v-else-if="type.value === ConfigurationVariableType.LIST"
			v-model="value as string[]"
			color="secondary"
			dense
			hide-bottom-space
			hide-dropdown-icon
			input-debounce="0"
			label="Value"
			multiple
			new-value-mode="add"
			use-chips
			use-input
		/>
		<template v-else>
			<q-input
				v-model="value as string"
				:label="isSecretName ? 'Secret name' : 'Value'"
				:type="inputType"
				autocomplete="off"
				color="secondary"
				dense
			>
				<template
					v-if="type.value === ConfigurationVariableType.PASSWORD"
					#append
				>
					<q-btn
						:aria-label="passwordVisible ? 'Hide value' : 'Show value'"
						:icon="
							passwordVisible ? 'sym_o_visibility_off' : 'sym_o_visibility'
						"
						flat
						padding="sm"
						@click="passwordVisible = !passwordVisible"
					/>
				</template>
			</q-input>
			<q-input
				v-if="type.value === ConfigurationVariableType.AWS"
				v-model="valueKey"
				color="secondary"
				dense
				label="Key"
			/>
		</template>
	</div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import TypeSelect from 'components/basic/typeSelect.vue';
import {
	ConfigurationVariableType,
	valueConverter,
} from 'components/constantVariables/constantVariable';

const type = defineModel<{ value: ConfigurationVariableType }>('type', {
	required: true,
});
const value = defineModel<unknown>('value', { required: true });
const valueKey = defineModel<string>('valueKey', { required: true });

const passwordVisible = ref(false);

const isSecretName = computed(() =>
	[ConfigurationVariableType.AWS, ConfigurationVariableType.AZURE].includes(
		type.value.value,
	),
);

const inputType = computed(() => {
	switch (type.value.value) {
		case ConfigurationVariableType.PASSWORD:
			return passwordVisible.value ? 'text' : 'password';
		case ConfigurationVariableType.NUMBER:
			return 'number';
		case ConfigurationVariableType.TEXT:
			return 'textarea';
		default:
			return 'text';
	}
});

// What was entered is kept, as far as the other type can hold it
watch(
	() => type.value.value,
	(next) => {
		passwordVisible.value = false;
		value.value = valueConverter(value.value, next);
	},
);
</script>
