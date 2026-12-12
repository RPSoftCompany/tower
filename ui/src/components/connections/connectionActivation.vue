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
	<!-- Whether Tower uses the integration. Saved like any other setting. -->
	<settings-section :description="description" :title="title">
		<template #actions>
			<q-toggle
				:aria-label="title"
				:model-value="modelValue"
				class="tower-connection-switch"
				color="accent"
				@update:model-value="emit('update:modelValue', $event)"
			/>
		</template>
		<span
			:class="{
				'tower-connection-state--on': modelValue,
				'tower-connection-state--pending': modelValue !== saved,
			}"
			class="tower-connection-state"
		>
			{{ stateText }}
		</span>
	</settings-section>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import SettingsSection from 'components/settings/settingsSection.vue';

const props = defineProps<{
	modelValue: boolean;
	// What is saved: a change is not in use before saving
	saved: boolean;
	title: string;
	description: string;
}>();
const emit = defineEmits(['update:modelValue']);

const stateText = computed(() => {
	if (props.modelValue === props.saved) {
		return props.modelValue ? 'Enabled' : 'Disabled';
	}
	return props.modelValue ? 'Enabled when you save' : 'Disabled when you save';
});
</script>
