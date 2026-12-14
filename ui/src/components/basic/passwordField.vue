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
	<!-- A password typed by the user, with a button to show it. Its value is
	     the model only: nothing is kept anywhere else. -->
	<q-input
		ref="field"
		v-bind="$attrs"
		:model-value="modelValue"
		:type="shown ? 'text' : 'password'"
		autocapitalize="off"
		autocorrect="off"
		outlined
		spellcheck="false"
		@update:model-value="emit('update:modelValue', `${$event ?? ''}`)"
	>
		<template #append>
			<!-- Keeps the focus and the caret in the field when clicked -->
			<q-btn
				:aria-label="shown ? 'Hide password' : 'Show password'"
				:icon="shown ? 'sym_o_visibility_off' : 'sym_o_visibility'"
				class="tower-password-toggle"
				flat
				round
				size="sm"
				@click="shown = !shown"
				@mousedown.prevent
			/>
		</template>
	</q-input>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { QInput } from 'quasar';

defineOptions({ inheritAttrs: false });

defineProps<{ modelValue: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const shown = ref(false);
const field = ref<QInput | null>(null);

defineExpose({
	focus: () => field.value?.focus(),
	// Hidden again, as when the page opened
	hide: () => (shown.value = false),
});
</script>
