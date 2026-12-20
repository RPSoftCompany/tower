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
	<!-- The section of Settings shown; opens the list of all, by category -->
	<button
		:aria-expanded="open ? 'true' : 'false'"
		:aria-label="`Settings section: ${current?.section.label ?? 'none'}, in ${current?.category.label ?? 'Settings'}. Choose another`"
		aria-controls="tower-settings-sections"
		aria-haspopup="dialog"
		class="tower-settings-selector"
		type="button"
		@click="open = true"
	>
		<q-icon
			:name="current?.section.icon ?? 'sym_o_tune'"
			aria-hidden="true"
			size="1.125rem"
		/>
		<span class="tower-settings-selector__text">
			<span class="tower-settings-selector__category">
				{{ current?.category.label }}
			</span>
			<span class="tower-settings-selector__section">
				{{ current?.section.label }}
			</span>
		</span>
		<q-icon aria-hidden="true" name="sym_o_expand_more" size="1.25rem" />
	</button>

	<q-dialog v-model="open" position="bottom">
		<div
			id="tower-settings-sections"
			aria-labelledby="tower-settings-sections-title"
			class="tower-settings-sheet"
			role="dialog"
		>
			<div class="tower-settings-sheet__head">
				<h2
					id="tower-settings-sections-title"
					class="tower-settings-sheet__title"
				>
					Settings sections
				</h2>
				<q-btn
					v-close-popup
					aria-label="Close settings sections"
					flat
					icon="sym_o_close"
					round
				/>
			</div>
			<nav aria-labelledby="tower-settings-sections-title">
				<section
					v-for="category of categories"
					:key="category.name"
					:aria-labelledby="`tower-settings-category-${category.name}`"
					class="tower-settings-sheet__group"
				>
					<h3
						:id="`tower-settings-category-${category.name}`"
						class="tower-settings-sheet__category"
					>
						{{ category.label }}
					</h3>
					<button
						v-for="item of category.sections"
						:key="item.url"
						:aria-current="item.url === modelValue ? 'page' : undefined"
						:class="{
							'tower-context-nav__item--active': item.url === modelValue,
						}"
						class="tower-context-nav__item tower-settings-sheet__item"
						type="button"
						@click="choose(item.url)"
					>
						<q-icon :name="item.icon" aria-hidden="true" size="1.125rem" />
						<span class="tw:min-w-0">{{ item.label }}</span>
					</button>
				</section>
			</nav>
		</div>
	</q-dialog>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import {
	SETTINGS_BASE,
	SettingsCategory,
	settingsSectionOf,
} from 'components/settings/settingsNavigation';

const props = defineProps<{
	modelValue: string;
	categories: Array<SettingsCategory>;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const open = ref(false);
const current = computed(() =>
	settingsSectionOf(`${SETTINGS_BASE}/${props.modelValue}`),
);

// Closed first: a question about unsaved changes may follow
const choose = (url: string) => {
	open.value = false;
	emit('update:modelValue', url);
};
</script>
