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
	<!-- An explanation that opens on hover and on keyboard focus -->
	<button
		:aria-label="`About ${label}`"
		class="tower-info-tip"
		type="button"
		@blur="shown = false"
		@focus="shown = true"
		@keydown.esc="shown = false"
		@mouseenter="shown = true"
		@mouseleave="shown = false"
	>
		<q-icon aria-hidden="true" name="sym_o_info" size="0.875rem" />
		<span class="sr-only">{{ text }}</span>
		<q-tooltip :model-value="shown" class="tw:max-w-xs" no-parent-event>
			<div class="tw:font-semibold">{{ label }}</div>
			<div>{{ text }}</div>
		</q-tooltip>
	</button>
</template>

<script lang="ts" setup>
import { ref } from 'vue';

defineProps<{
	label: string;
	text: string;
}>();

const shown = ref(false);
</script>
