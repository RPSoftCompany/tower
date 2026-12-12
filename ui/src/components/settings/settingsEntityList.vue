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
	<!-- A searchable list of entities: users, groups… -->
	<section :aria-labelledby="titleId" class="tower-entity-list">
		<header class="tower-entity-list__header">
			<div class="tw:flex tw:items-baseline tw:gap-2 tw:min-w-0">
				<h2 :id="titleId" class="tower-entity-list__title">{{ title }}</h2>
				<span
					v-if="!loading && !error"
					aria-live="polite"
					class="tower-entity-list__count"
				>
					{{ countText }}
				</span>
			</div>
			<q-btn
				v-if="addLabel"
				:label="addLabel"
				class="tw:bg-action tw:ml-auto"
				flat
				icon="sym_o_add"
				no-caps
				@click="emit('add')"
			/>
		</header>
		<div v-if="searchable" class="tower-entity-list__search">
			<q-input
				:aria-label="searchLabel"
				:model-value="search"
				:placeholder="`${searchLabel}...`"
				clear-icon="sym_o_close"
				clearable
				dense
				outlined
				@update:model-value="emit('update:search', String($event ?? ''))"
			>
				<template #prepend>
					<q-icon name="sym_o_search" size="1rem" />
				</template>
			</q-input>
		</div>
		<!-- Actions on the whole list, such as reordering -->
		<div v-if="$slots.tools" class="tower-entity-list__tools">
			<slot name="tools" />
		</div>

		<div class="tower-entity-list__items">
			<div v-if="loading && total === 0" class="tower-entity-list__state">
				<q-spinner size="1.25rem" />
				<span>Loading {{ title.toLowerCase() }}…</span>
			</div>
			<empty-state
				v-else-if="error"
				:title="`${title} could not be loaded`"
				error
				icon="sym_o_error"
				text="Check your connection and try again."
			>
				<q-btn
					class="tower-btn-secondary"
					flat
					icon="sym_o_refresh"
					label="Try again"
					@click="emit('retry')"
				/>
			</empty-state>
			<empty-state
				v-else-if="total === 0"
				:icon="emptyIcon"
				:text="emptyText"
				:title="emptyTitle"
			/>
			<empty-state
				v-else-if="shown === 0"
				:title="`No ${title.toLowerCase()} match your search.`"
				icon="sym_o_search_off"
			>
				<q-btn
					class="tower-btn-secondary"
					flat
					label="Clear search"
					@click="emit('update:search', '')"
				/>
			</empty-state>
			<ul
				v-else
				:aria-label="title"
				class="tower-entity-list__list"
				@keydown.down.prevent="moveFocus($event, 1)"
				@keydown.up.prevent="moveFocus($event, -1)"
			>
				<slot />
			</ul>
		</div>
	</section>
</template>

<script lang="ts" setup>
import { useId } from 'vue';
import EmptyState from 'components/basic/emptyState.vue';

withDefaults(
	defineProps<{
		title: string;
		countText: string;
		searchLabel?: string;
		search?: string;
		searchable?: boolean;
		total: number;
		shown: number;
		emptyTitle: string;
		emptyText?: string;
		emptyIcon?: string;
		addLabel?: string;
		loading?: boolean;
		error?: boolean;
	}>(),
	{
		searchLabel: '',
		search: '',
		searchable: true,
		emptyText: '',
		emptyIcon: 'sym_o_inbox',
		addLabel: '',
		loading: false,
		error: false,
	},
);

const emit = defineEmits(['update:search', 'add', 'retry']);

const titleId = useId();

/**
 * Up and down move between the entries without leaving the list
 */
const moveFocus = (event: KeyboardEvent, step: number) => {
	const list = event.currentTarget as HTMLElement;
	const buttons = Array.from(
		list.querySelectorAll<HTMLElement>('button.tower-entity-item'),
	);
	const index = buttons.indexOf(document.activeElement as HTMLElement);
	buttons[index + step]?.focus();
};
</script>
