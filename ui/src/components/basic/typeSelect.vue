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
	<q-select
		v-model="localType"
		:aria-label="withLabel ? undefined : 'Type'"
		:borderless="!standard"
		:disable="disabled"
		:hide-dropdown-icon="disabled"
		:label="withLabel ? 'Type' : undefined"
		:options="typeOptions"
		class="tower-type"
		dense
		dropdown-icon="sym_o_keyboard_arrow_down"
		options-dense
	>
		<template v-slot:selected>{{ getTypeLabel(localType?.value) }}</template>
	</q-select>
</template>

<script lang="ts" setup>
import { typeOptions } from 'components/constantVariables/constantVariable';
import { computed } from 'vue';

//====================================================
// Props
//====================================================
const props = defineProps(['modelValue', 'withLabel', 'disabled', 'standard']);

//====================================================
// Emits
//====================================================
const emit = defineEmits(['update:modelValue']);

//====================================================
// Computed
//====================================================
const localType = computed({
	get: () => props.modelValue,
	set: (value) => emit('update:modelValue', value),
});

//====================================================
// Methods
//====================================================
/**
 * getTypeLabel
 * @param type
 */
const getTypeLabel = (type: string) => {
	const found = typeOptions.find((el) => {
		return el.value === type;
	});

	if (found) {
		return found.label;
	}

	return '';
};
</script>

<style scoped></style>
