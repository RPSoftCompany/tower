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
	<!--
		A search or filter field. Its label stays visible: above the field, or
		before it in a toolbar (inline). The icon only supplements it. The
		input is also named with aria-label, as Quasar's own label element
		around it would add the clear button to the name.
	-->
	<div
		:class="[
			'tower-search',
			{ 'tower-search--inline': inline },
			$attrs.class as string,
		]"
	>
		<label :for="id" class="tower-search__label">{{ label }}</label>
		<q-input
			v-bind="inputAttrs"
			:aria-label="label"
			:debounce="debounce"
			:for="id"
			:model-value="modelValue"
			clear-icon="sym_o_close"
			clearable
			dense
			outlined
			@update:model-value="emit('update:modelValue', String($event ?? ''))"
		>
			<template #prepend>
				<q-icon :name="icon ?? 'sym_o_search'" aria-hidden="true" size="1rem" />
			</template>
		</q-input>
	</div>
</template>

<script lang="ts" setup>
import { computed, useAttrs, useId } from 'vue';

defineOptions({ inheritAttrs: false });

defineProps<{
	modelValue: string | null | undefined;
	label: string;
	// The label before the field, for toolbars
	inline?: boolean | undefined;
	debounce?: number | undefined;
	icon?: string | undefined;
}>();
const emit = defineEmits(['update:modelValue']);

const attrs = useAttrs();
const id = `tower-search-${useId()}`;

// The class goes to the wrapper, everything else to the input
const inputAttrs = computed(() => {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const { class: _class, ...rest } = attrs;
	return rest;
});
</script>
