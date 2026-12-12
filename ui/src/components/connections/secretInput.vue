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
	<!-- A credential: hidden until shown on purpose. Showing it changes nothing.
	     The aria-label keeps the reveal button out of the field's name. -->
	<q-input
		:aria-label="label"
		:label="hideLabel ? undefined : label"
		:model-value="modelValue"
		:type="visible ? 'text' : 'password'"
		autocomplete="new-password"
		class="tower-mono-input"
		hide-bottom-space
		outlined
		@update:model-value="emit('update:modelValue', $event)"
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
</template>

<script lang="ts" setup>
import { ref } from 'vue';

defineProps<{
	modelValue: string | null | undefined;
	label: string;
	// Named only for assistive technologies, as in a table row
	hideLabel?: boolean;
}>();
const emit = defineEmits(['update:modelValue']);

const visible = ref(false);
</script>
