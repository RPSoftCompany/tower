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
	<div class="tw:h-full tw:flex tw:flex-col">
		<div class="tw:flex-none">
			<h1>Settings</h1>
			<p class="tower-page-description">
				Manage Tower's security, configuration and integrations.
			</p>
			<!-- Small windows: one selector for every section -->
			<settings-section-selector
				v-if="compact"
				v-model="selectedNode"
				:categories="SETTINGS_CATEGORIES"
			/>
			<q-tabs v-else v-model="groupTab" align="left" class="tower-tabs" dense>
				<q-tab
					v-for="category of SETTINGS_CATEGORIES"
					:key="category.name"
					:label="category.label"
					:name="category.name"
				/>
			</q-tabs>
		</div>
		<div class="tower-settings-body">
			<!-- Sections of the category, when it has more than one -->
			<settings-context-nav
				v-if="!compact && currentTabs.length > 1"
				v-model="selectedNode"
				:items="currentTabs"
				:label="`Sections of ${currentTabLabel}`"
				class="tower-settings-body__nav"
			/>
			<div class="tower-settings-body__content">
				<router-view v-slot="{ Component }">
					<transition
						enter-active-class="animated fadeIn"
						leave-active-class="animated fadeOut"
						mode="out-in"
					>
						<component :is="Component" />
					</transition>
				</router-view>
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue';
import SettingsContextNav from 'components/settings/settingsContextNav.vue';
import SettingsSectionSelector from 'components/settings/settingsSectionSelector.vue';
import {
	SETTINGS_BASE,
	SETTINGS_CATEGORIES,
	settingsSectionOf,
} from 'components/settings/settingsNavigation';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { navigationStore } from 'stores/navigation';

//====================================================
// Const
//====================================================
const route = useRoute();
const router = useRouter();
const navigationSt = navigationStore();
const $q = useQuasar();

// As the header of the application: below 768 px
const compact = computed(() => $q.screen.width < 768);

//====================================================
// Data
//====================================================
const selectedNode = ref('');
const groupTab = ref('');

const category = computed(() =>
	SETTINGS_CATEGORIES.find((el) => el.name === groupTab.value),
);
// Sections of the chosen category
const currentTabs = computed(() => category.value?.sections ?? []);
const currentTabLabel = computed(() => category.value?.label ?? '');

//====================================================
// Methods
//====================================================
// The category and section of the page shown
const setTabs = (current: string) => {
	const found = settingsSectionOf(current);
	if (found) {
		selectedNode.value = found.section.url;
		groupTab.value = found.category.name;
	}
};

onMounted(() => {
	setTabs(route.path);
});

//====================================================
// Watch
//====================================================
watch(
	() => route.path,
	(current) => {
		setTabs(current);
	},
);

watch(
	() => selectedNode.value,
	(current) => {
		if (current && route.path !== `${SETTINGS_BASE}/${current}`) {
			router.push(`${SETTINGS_BASE}/${current}`);
		}
	},
);

// Another category: its first section, unless the section shown is in it
watch(
	() => groupTab.value,
	(current, previous) => {
		if (current && previous && current !== previous) {
			const sections = category.value?.sections ?? [];
			if (!sections.some((el) => el.url === selectedNode.value)) {
				selectedNode.value = sections[0]?.url ?? '';
			}
		}
	},
);

// Kept editing: the tabs show the page again
watch(
	() => navigationSt.getShowDialog,
	(current) => {
		if (!current && !navigationSt.canNavigate) {
			setTabs(route.path);
		}
	},
);
</script>
