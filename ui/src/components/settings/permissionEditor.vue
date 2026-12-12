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
	<!-- Which permissions a group has: categories of checkboxes -->
	<div class="tower-permissions">
		<div class="tower-permissions__toolbar">
			<q-input
				v-model="filter"
				aria-label="Filter permissions"
				class="tw:flex-1"
				clear-icon="sym_o_close"
				clearable
				dense
				outlined
				placeholder="Filter permissions..."
			>
				<template #prepend>
					<q-icon name="sym_o_filter_list" size="1rem" />
				</template>
			</q-input>
			<label class="tower-permissions__granted">
				<input v-model="grantedOnly" class="tower-checkbox" type="checkbox" />
				Granted only
			</label>
		</div>
		<div v-if="filtering" aria-live="polite" class="tower-permissions__showing">
			Showing {{ shownCount }} of {{ catalog.length }} permissions
		</div>

		<empty-state
			v-if="catalog.length === 0"
			icon="sym_o_shield"
			title="No permissions are defined."
		/>
		<empty-state
			v-else-if="categories.length === 0 && filter"
			icon="sym_o_search_off"
			title="No permissions match your filter."
		>
			<q-btn
				class="tower-btn-secondary"
				flat
				label="Clear filter"
				@click="filter = ''"
			/>
		</empty-state>
		<empty-state
			v-else-if="categories.length === 0"
			icon="sym_o_shield"
			title="This group has no granted permissions."
		>
			<q-btn
				class="tower-btn-secondary"
				flat
				label="Show all permissions"
				@click="grantedOnly = false"
			/>
		</empty-state>

		<div
			v-for="category of categories"
			:key="category.name"
			class="tower-permission-category"
		>
			<h4 class="tower-permission-category__header">
				<button
					:aria-controls="`${uid}-${category.index}`"
					:aria-expanded="isOpen(category.name)"
					:disabled="filtering"
					class="tower-permission-category__toggle"
					type="button"
					@click="toggle(category.name)"
				>
					<q-icon
						:name="
							isOpen(category.name)
								? 'sym_o_expand_more'
								: 'sym_o_chevron_right'
						"
						aria-hidden="true"
						size="1rem"
					/>
					<span class="tower-permission-category__name">{{
						category.name
					}}</span>
					<span
						v-if="category.changed > 0 && !isOpen(category.name)"
						class="tower-pending tower-permission-category__changed"
						>{{ category.changed }} unsaved</span
					>
					<span class="tower-permission-category__count"
						>{{ category.granted }} of {{ category.total }} granted</span
					>
				</button>
			</h4>
			<ul
				v-show="isOpen(category.name)"
				:id="`${uid}-${category.index}`"
				class="tower-permission-list"
			>
				<li
					v-for="permission of category.permissions"
					:key="permission.name"
					:class="{ 'tower-permission--changed': changed(permission.name) }"
					class="tower-permission"
				>
					<label class="tower-permission__main">
						<input
							:aria-describedby="
								permission.description || changed(permission.name)
									? `${uid}-${permission.name}-d`
									: undefined
							"
							:checked="modelValue.includes(permission.name)"
							:disabled="disable"
							class="tower-checkbox"
							type="checkbox"
							@change="toggleRole(permission.name)"
						/>
						<span class="tw:min-w-0">
							<span
								:class="{ 'tower-mono': !permission.known }"
								class="tower-permission__label"
								>{{ permission.label }}</span
							>
							<span v-if="permission.known" class="tower-permission__id">{{
								permission.name
							}}</span>
						</span>
					</label>
					<div
						:id="`${uid}-${permission.name}-d`"
						class="tower-permission__more"
					>
						<span v-if="changed(permission.name)" class="tower-pending">{{
							modelValue.includes(permission.name)
								? 'Will be granted'
								: 'Will be revoked'
						}}</span>
						<span
							v-if="permission.description"
							class="tower-permission__description"
							>{{ permission.description }}</span
						>
					</div>
				</li>
			</ul>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, reactive, ref, useId } from 'vue';
import EmptyState from 'components/basic/emptyState.vue';
import {
	categoryRank,
	describePermission,
	PermissionInfo,
} from 'pages/settings/types/permissions';

const props = withDefaults(
	defineProps<{
		// Every permission there is
		catalog: Array<string>;
		// Granted now, with unsaved changes
		modelValue: Array<string>;
		// Granted as saved
		saved: Array<string>;
		disable?: boolean;
	}>(),
	{ disable: false },
);

const emit = defineEmits(['update:modelValue']);

const uid = useId();
const filter = ref('');
const grantedOnly = ref(false);
// Categories closed by the user; filtering shows every matching one
const closed = reactive(new Set<string>());

const filtering = computed(() => !!filter.value || grantedOnly.value);

const changed = (name: string) => {
	return props.modelValue.includes(name) !== props.saved.includes(name);
};

const isOpen = (category: string) => filtering.value || !closed.has(category);

const toggle = (category: string) => {
	if (closed.has(category)) {
		closed.delete(category);
	} else {
		closed.add(category);
	}
};

const toggleRole = (name: string) => {
	const next = props.modelValue.includes(name)
		? props.modelValue.filter((el) => el !== name)
		: [...props.modelValue, name].sort();
	emit('update:modelValue', next);
};

const all = computed(() => props.catalog.map(describePermission));

const matches = (permission: PermissionInfo) => {
	const text = filter.value?.toLowerCase() ?? '';
	if (
		text &&
		![permission.label, permission.name, permission.category].some((el) =>
			el.toLowerCase().includes(text),
		)
	) {
		return false;
	}

	// Revoked ones stay until the filter changes, so they can be granted again
	return (
		!grantedOnly.value ||
		props.modelValue.includes(permission.name) ||
		changed(permission.name)
	);
};

const categories = computed(() => {
	const byName = new Map<string, Array<PermissionInfo>>();
	for (const permission of all.value) {
		const list = byName.get(permission.category) ?? [];
		list.push(permission);
		byName.set(permission.category, list);
	}

	return Array.from(byName.entries())
		.sort(([a], [b]) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))
		.map(([name, permissions], index) => ({
			name,
			index,
			total: permissions.length,
			granted: permissions.filter((el) => props.modelValue.includes(el.name))
				.length,
			changed: permissions.filter((el) => changed(el.name)).length,
			permissions: permissions.filter(matches),
		}))
		.filter((el) => el.permissions.length > 0);
});

const shownCount = computed(() =>
	categories.value.reduce((sum, el) => sum + el.permissions.length, 0),
);
</script>
