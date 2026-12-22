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
	<!-- One of a few options, as native radio buttons -->
	<div :aria-label="label" class="tower-segmented" role="radiogroup">
		<label
			v-for="option of options"
			:key="option.value"
			:class="{
				'tower-segmented__option--active': option.value === modelValue,
				'tower-segmented__option--disabled': option.disable,
			}"
			class="tower-segmented__option"
		>
			<input
				:checked="option.value === modelValue"
				:disabled="option.disable"
				:name="name"
				:value="option.value"
				class="tw:sr-only"
				type="radio"
				@change="emit('update:modelValue', option.value)"
			/>
			{{ option.label }}
		</label>
	</div>
</template>

<script lang="ts" setup>
import { useId } from 'vue';

defineProps<{
	modelValue: string;
	options: Array<{ label: string; value: string; disable?: boolean }>;
	label: string;
}>();

const emit = defineEmits(['update:modelValue']);

const name = useId();
</script>
