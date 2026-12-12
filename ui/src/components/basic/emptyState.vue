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
	<div
		:role="error ? 'alert' : undefined"
		class="tower-empty-state"
		:class="{ 'tower-empty-state--error': error }"
	>
		<q-icon :name="icon" aria-hidden="true" class="tower-empty-state__icon" />
		<div class="tower-empty-state__title">{{ title }}</div>
		<div v-if="text" class="tower-empty-state__text">{{ text }}</div>
		<div v-if="$slots.default" class="tower-empty-state__actions">
			<slot />
		</div>
	</div>
</template>

<script lang="ts" setup>
/**
 * What happened, and what can be done next, where there is nothing to show
 */
withDefaults(
	defineProps<{
		icon?: string;
		title: string;
		text?: string;
		error?: boolean;
	}>(),
	{ icon: 'sym_o_list', text: '', error: false },
);
</script>
