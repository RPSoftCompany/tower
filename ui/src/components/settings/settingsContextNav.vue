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
	<!-- The sections of a settings category, as a vertical list -->
	<nav :aria-label="label" class="tower-context-nav">
		<button
			v-for="item of items"
			:key="item.url"
			:aria-current="item.url === modelValue ? 'page' : undefined"
			:class="{ 'tower-context-nav__item--active': item.url === modelValue }"
			class="tower-context-nav__item"
			type="button"
			@click="emit('update:modelValue', item.url)"
		>
			<q-icon :name="item.icon" aria-hidden="true" size="1rem" />
			<span class="tw:truncate">{{ item.label }}</span>
		</button>
	</nav>
</template>

<script lang="ts" setup>
export interface ContextNavItem {
	label: string;
	url: string;
	icon: string;
}

defineProps<{
	items: Array<ContextNavItem>;
	modelValue: string;
	label: string;
}>();

const emit = defineEmits(['update:modelValue']);
</script>
