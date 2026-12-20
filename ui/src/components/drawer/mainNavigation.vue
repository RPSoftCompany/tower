<!--
  - Copyright RPSoft 2019,2026. All Rights Reserved.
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
	<!-- The main navigation: in the sidebar, or with labels in the drawer -->
	<nav
		aria-label="Main"
		:class="{ 'tower-nav--labels': labels }"
		@click="chosen"
		class="tw:flex-1 tw:min-h-0 tw:overflow-y-auto tw:flex tw:flex-col tw:px-3"
	>
		<template v-for="entry of main" :key="entry.key">
			<drawer-link
				v-if="entry.kind === 'link'"
				:check-reg-ex="entry.checkRegEx"
				:icon="entry.icon"
				:link="entry.link"
				:title="entry.title"
			/>
			<expansion-link
				v-else
				:icon="entry.icon"
				:items="entry.items"
				:label="entry.label"
			/>
		</template>
	</nav>
	<div
		:class="{ 'tower-nav--labels': labels }"
		class="tw:border-t tw:border-line tw:px-3 tw:py-3"
		@click="chosen"
	>
		<drawer-link
			v-if="settings"
			:check-reg-ex="settings.checkRegEx"
			:icon="settings.icon"
			:link="settings.link"
			:title="settings.title"
		/>
		<user-link />
	</div>
</template>

<script lang="ts" setup>
import DrawerLink from 'components/drawer/drawerLink.vue';
import ExpansionLink from 'components/drawer/expansionLink.vue';
import UserLink from 'components/drawer/userLink.vue';
import { useNavigation } from 'components/drawer/navigation';
import { NAVIGATION_LABELS } from 'components/drawer/types';
import { provide } from 'vue';

const props = defineProps<{
	// With the label of every link, in the drawer of small windows
	labels?: boolean;
}>();
const emit = defineEmits<{ navigate: [] }>();
provide(NAVIGATION_LABELS, props.labels);

const { main, settings } = useNavigation();

// A link was chosen
const chosen = (event: MouseEvent) => {
	if ((event.target as HTMLElement).closest('a[href]')) emit('navigate');
};
</script>
