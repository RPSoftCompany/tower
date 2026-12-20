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
		:aria-expanded="opened"
		:aria-label="label"
		class="tower-nav-item"
		clickable
		role="button"
		@click="opened = !opened"
	>
		<q-tooltip v-if="collapsed" anchor="center right" self="center left">
			{{ label }}: {{ opened ? 'hide' : 'show' }} pages
		</q-tooltip>
		<q-icon :name="icon" size="1.125rem" />
		<div class="tower-nav-label tw:hidden tw:xl:block tw:grow">{{ label }}</div>
		<q-icon
			:class="{ 'rotate-90': opened }"
			class="tw:transition-transform tw:duration-150 tw:text-secondary"
			name="sym_o_chevron_right"
			size="1rem"
		/>
	</q-item>
	<transition
		enter-active-class="animated fadeIn"
		leave-active-class="animated fadeOut"
	>
		<div v-if="opened" class="tower-nav-group">
			<template v-for="item of items" :key="item?.link">
				<drawer-link
					v-if="item"
					:check-reg-ex="item.checkRegEx"
					:icon="item.icon"
					:link="item.link"
					:title="item.title"
				/>
			</template>
		</div>
	</transition>
</template>

<script lang="ts" setup>
import { computed, inject, PropType, ref, watch } from 'vue';
import { LinkProps, NAVIGATION_LABELS } from 'components/drawer/types';
import DrawerLink from 'components/drawer/drawerLink.vue';
import { useRoute } from 'vue-router';
import { useQuasar } from 'quasar';

const route = useRoute();
const $q = useQuasar();
const labels = inject(NAVIGATION_LABELS, false);
const collapsed = computed(() => !labels && $q.screen.width < 1280);

/**
 * Props
 */
const props = defineProps({
	items: { type: Array as PropType<Array<LinkProps>> },
	label: { type: String },
	icon: { type: String },
});

/**
 * Computed
 */
const hasCurrentRoute = computed(() => {
	if (props.items) {
		return props.items.some((el: LinkProps) => {
			return el.link === route.path;
		});
	}

	return false;
});

/**
 * Data
 */
// Groups stay opened or closed as the user left them, also after a reload
const storageKey = `tower.navigation.${props.label ?? ''}.opened`;
const stored = localStorage.getItem(storageKey);

// The current page is always visible
const opened = ref(stored === null ? hasCurrentRoute.value : stored === 'true');
if (hasCurrentRoute.value) {
	opened.value = true;
}
watch(hasCurrentRoute, (current) => {
	opened.value = opened.value || current;
});
watch(opened, (current) => {
	localStorage.setItem(storageKey, String(current));
});
</script>
