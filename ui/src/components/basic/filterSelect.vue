<!--
  - Copyright RPSoft 2019,2026. All Rights Reserved.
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
	<!--
		A filter with its label above it, always visible. The field is also
		named with aria-label: a div with the combobox role cannot be the target
		of a label element. Long lists can be searched by typing.
	-->
	<div :class="$attrs.class" class="tower-filter-select">
		<label :for="id" class="tower-search__label">{{ label }}</label>
		<q-select
			:aria-label="label"
			:for="id"
			:input-debounce="0"
			:model-value="modelValue"
			:options="shown"
			:use-input="searchable"
			dense
			dropdown-icon="sym_o_keyboard_arrow_down"
			:fill-input="searchable"
			:hide-selected="searchable"
			emit-value
			map-options
			options-dense
			outlined
			@filter="filter"
			@update:model-value="emit('update:modelValue', $event ?? '')"
		>
			<template v-if="icon" #prepend>
				<q-icon :name="icon" aria-hidden="true" size="1rem" />
			</template>
			<template #no-option>
				<q-item>
					<q-item-section class="tower-filter-count">No matches</q-item-section>
				</q-item>
			</template>
		</q-select>
	</div>
</template>

<script lang="ts" setup>
import { computed, ref, useId } from 'vue';

defineOptions({ inheritAttrs: false });

export interface FilterOption {
	value: string;
	label: string;
}

const props = defineProps<{
	modelValue: string;
	options: FilterOption[];
	label: string;
	icon?: string;
	/** The options can be searched by typing */
	searchable?: boolean;
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const id = `tower-filter-${useId()}`;
const needle = ref('');

const shown = computed(() => {
	const text = needle.value.trim().toLowerCase();

	return text
		? props.options.filter((el) => el.label.toLowerCase().includes(text))
		: props.options;
});

const filter = (value: string, update: (fn: () => void) => void) => {
	update(() => {
		// The selected label stays in the field; it does not filter the list
		const selected = props.options.find((el) => el.value === props.modelValue);
		needle.value = value === selected?.label ? '' : value;
	});
};
</script>
