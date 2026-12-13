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
	<!-- Unsaved changes, before another entity is shown -->
	<q-dialog
		:model-value="modelValue"
		@update:model-value="emit('update:modelValue', $event)"
	>
		<q-card class="tw:w-120 tw:max-w-full">
			<q-card-section>
				<div class="text-h6">Unsaved changes</div>
			</q-card-section>
			<q-card-section>
				The changes to <strong>{{ current }}</strong> have not been saved. Save
				or discard them before opening <strong>{{ next }}</strong>.
			</q-card-section>
			<q-card-actions align="right">
				<q-btn v-close-popup flat label="Keep editing" />
				<q-btn
					v-close-popup
					class="tower-btn-secondary"
					flat
					label="Discard changes"
					@click="emit('discard')"
				/>
				<q-btn
					v-if="showSave"
					v-close-popup
					:disable="!canSave"
					class="tw:bg-action"
					flat
					label="Save changes"
					@click="emit('save')"
				/>
			</q-card-actions>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
withDefaults(
	defineProps<{
		modelValue: boolean;
		current: string;
		next: string;
		canSave?: boolean;
		// The editor can save from here
		showSave?: boolean;
	}>(),
	{ canSave: true, showSave: true },
);

const emit = defineEmits(['update:modelValue', 'save', 'discard']);
</script>
