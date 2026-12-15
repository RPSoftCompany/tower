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
	<q-item
		:aria-current="active ? 'page' : undefined"
		:aria-label="title"
		:class="{ 'tower-nav-item--active': active }"
		:to="link"
		active-class=""
		class="tower-nav-item"
	>
		<q-tooltip v-if="collapsed" anchor="center right" self="center left">
			{{ title }}
		</q-tooltip>
		<q-icon v-if="icon" :name="icon" size="1.125rem" />
		<div class="tw:hidden tw:xl:block tw:truncate">{{ title }}</div>
	</q-item>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useQuasar } from 'quasar';

const $q = useQuasar();

/**
 * Interfaces
 */
export interface LinkProps {
	title: string;
	link?: string;
	icon?: string;
	checkRegEx: RegExp;
}

const route = useRoute();

/**
 * Props
 */
const props = withDefaults(defineProps<LinkProps>(), {
	link: '#',
	icon: '',
});

/**
 * Computed
 */
const active = computed(() => props.checkRegEx.test(route.path));

// The same width as in the classes of Tailwind (xl)
const collapsed = computed(() => $q.screen.width < 1280);
</script>
