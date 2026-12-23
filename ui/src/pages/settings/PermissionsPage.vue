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
	<settings-master-detail
		v-model:open="detailOpen"
		:dirty="false"
		:has="hasBase"
		:ready="bases.length > 0"
		:selected="currentBase?.name ?? null"
		back-label="All bases"
		detail-label="Base details"
		missing-text="This base does not exist, or cannot be shown."
		@select="selectBaseNamed"
	>
		<template #dialogs>
			<!-- Selecting or deselecting changes who sees a value: confirmed when saving -->
			<q-dialog v-model="confirmDialog">
				<q-card class="tw:w-130 tw:max-w-full">
					<q-card-section>
						<div class="text-h6">Save custom permissions?</div>
					</q-card-section>
					<q-card-section class="tw:flex tw:flex-col tw:gap-3">
						<div v-if="added.length > 0">
							<div class="tw:font-medium">Selected: {{ listText(added) }}</div>
							<div class="tw:text-secondary">
								{{ added.length === 1 ? 'This value' : 'These values' }} will be
								hidden from everyone except administrators and groups given
								their permissions on the Groups page.
							</div>
							<div
								v-if="regainingGroups.length > 0"
								class="tower-inline-warning tw:mt-2"
								role="note"
							>
								<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
								<span
									>Groups that still list these permissions get them again:
									{{ regainingGroups.join(', ') }}.</span
								>
							</div>
						</div>
						<div v-if="removed.length > 0">
							<div class="tw:font-medium">
								Deselected: {{ listText(removed) }}
							</div>
							<div class="tw:text-secondary">
								{{ removed.length === 1 ? 'This value' : 'These values' }} will
								no longer be restricted: users see and change them with their
								general permissions again.
							</div>
						</div>
					</q-card-section>
					<q-card-actions align="right">
						<q-btn v-close-popup flat label="Cancel" />
						<q-btn
							v-close-popup
							class="tw:bg-action"
							flat
							label="Save changes"
							@click="savePermissions"
						/>
					</q-card-actions>
				</q-card>
			</q-dialog>
		</template>
		<template #list>
			<!-- Bases, in their order -->
			<settings-entity-list
				:count-text="`${bases.length} ${bases.length === 1 ? 'base' : 'bases'}`"
				:error="rolesError"
				:loading="rolesLoading"
				:searchable="false"
				:shown="bases.length"
				:total="bases.length"
				empty-icon="sym_o_domain"
				empty-title="No configuration bases available."
				title="Bases"
				@retry="getAllRoles"
			>
				<settings-entity-item
					v-for="base of bases"
					:key="base.name"
					:active="base.name === currentBase?.name"
					:icon="base.icon || 'sym_o_domain'"
					:meta="baseMeta(base.name)"
					:name="base.name"
					@select="selectBase(base)"
				/>
			</settings-entity-list>
		</template>
		<!-- The chosen base -->
		<empty-state
			v-if="!currentBase"
			icon="sym_o_domain"
			title="Select a base to manage its custom permissions."
		/>
		<template v-else>
			<header class="tower-entity-header">
				<span class="tower-entity-header__avatar">
					<q-icon
						:name="currentBase.icon || 'sym_o_domain'"
						aria-hidden="true"
						size="1.5rem"
					/>
				</span>
				<div class="tower-flow-text">
					<h2 :title="currentBase.name" class="tower-entity-header__name">
						{{ currentBase.name }}
					</h2>
					<div
						v-if="!modelsLoading && !modelsError && values.length > 0"
						class="tower-entity-header__meta"
					>
						{{ selectedText }}
					</div>
				</div>
			</header>

			<div class="tower-detail__sections">
				<settings-section
					description="A selected value is hidden from everyone except administrators and groups given its permissions on the Groups page: View, Modify and Modify constants of the value. Selecting creates these permissions; deselecting deletes them."
					icon="sym_o_shield"
					title="Custom permissions"
				>
					<div v-if="modelsLoading" class="tower-entity-list__state">
						<q-spinner size="1.25rem" />
						<span>Loading values…</span>
					</div>
					<empty-state
						v-else-if="modelsError"
						error
						icon="sym_o_error"
						text="Check your connection and try again."
						title="The values could not be loaded"
					>
						<q-btn
							class="tower-btn-secondary"
							flat
							icon="sym_o_refresh"
							label="Try again"
							@click="getModels(currentBase.name)"
						/>
					</empty-state>
					<empty-state
						v-else-if="values.length === 0"
						icon="sym_o_inbox"
						title="This base does not contain any values."
					/>
					<template v-else>
						<div class="tower-permissions__toolbar tw:flex-wrap">
							<search-field
								v-model="filter"
								class="tower-permissions__filter"
								label="Filter values"
								inline
							/>
							<segmented-control
								v-model="show"
								:options="[
									{ label: `All (${values.length})`, value: 'all' },
									{ label: `Selected (${selectedCount})`, value: 'selected' },
									{
										label: `Not selected (${values.length - selectedCount})`,
										value: 'unselected',
									},
								]"
								label="Show values"
							/>
						</div>

						<empty-state
							v-if="shownValues.length === 0 && filter"
							icon="sym_o_search_off"
							title="No values match your filter."
						>
							<q-btn
								class="tower-btn-secondary"
								flat
								label="Clear filter"
								@click="filter = ''"
							/>
						</empty-state>
						<empty-state
							v-else-if="shownValues.length === 0"
							icon="sym_o_check_box_outline_blank"
							:title="
								show === 'selected'
									? 'No values are selected for this base.'
									: 'All values are selected for this base.'
							"
						/>
						<div v-else class="tower-value-table">
							<div aria-hidden="true" class="tower-value-table__head">
								<span>Base value</span>
								<span>Changes</span>
							</div>
							<ul :aria-label="`Values of ${currentBase.name}`">
								<li
									v-for="value of shownValues"
									:key="value"
									:class="{ 'tower-value-row--changed': changed(value) }"
									class="tower-value-row"
								>
									<label class="tower-value-row__main">
										<input
											:checked="isSelected(value)"
											:disabled="saving"
											class="tower-checkbox"
											type="checkbox"
											@change="toggle(value)"
										/>
										<span class="tower-value-row__name">{{ value }}</span>
									</label>
									<span v-if="changed(value)" class="tower-pending">{{
										isSelected(value) ? 'Newly selected' : 'Deselected'
									}}</span>
								</li>
							</ul>
						</div>
					</template>
				</settings-section>
			</div>
		</template>
		<save-panel
			v-if="changeCount > 0 || saving"
			:change-count="changeCount"
			:loading="saving"
			:save-enabled="changeCount > 0"
			class="tower-detail__save"
			discardable
			@discard="discardChanges"
			@save-clicked="confirmDialog = true"
		/>
	</settings-master-detail>
</template>

<script lang="ts" setup>
import SearchField from 'components/basic/searchField.vue';
import { Role } from 'pages/settings/types/Role';
import { Group } from 'pages/settings/types/group';
import { computed, onMounted, ref, Ref, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { Base } from 'components/bases/base';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import SettingsMasterDetail from 'components/settings/settingsMasterDetail.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import { useQuasar } from 'quasar';
import { navigationStore } from 'stores/navigation';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const basesSt = basesStore();
const navigationSt = navigationStore();

// The permissions of one value, created together and deleted together
const viewRole = (base: string, value: string) =>
	`configurationModel.${base}.${value}.view`;
const valueRoles = (base: string, value: string) => [
	viewRole(base, value),
	`configurationModel.${base}.${value}.modify`,
	`constantVariable.${base}.${value}.modify`,
];

//====================================================
// Data
//====================================================
// Custom permissions as saved
const allRoles: Ref<Array<Role>> = ref([]);
const allGroups: Ref<Array<Group>> = ref([]);
// Selected values, as the names of their View permission, across all bases
const selection: Ref<Set<string>> = ref(new Set());
// Every value seen, per base, to know what was changed
const valuesByBase: Ref<Record<string, Array<string>>> = ref({});

const currentBase: Ref<Base | null> = ref(null);
const values: Ref<Array<string>> = ref([]);

const rolesLoading = ref(false);
const rolesError = ref(false);
const modelsLoading = ref(false);
const modelsError = ref(false);
const saving = ref(false);

const filter = ref('');
const show = ref('all');
const confirmDialog = ref(false);
let initialized = false;

const detailOpen = ref(false);

const hasBase = (name: string) => bases.value.some((el) => el.name === name);
const selectBaseNamed = (name: string) => {
	const base = bases.value.find((el) => el.name === name);
	if (base) {
		selectBase(base);
	}
};

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await getAllRoles();
});

//====================================================
// Computed
//====================================================
// In the order of the configuration model
const bases = computed(() => basesSt.getBases);

const savedSelection = computed(
	() => new Set(allRoles.value.map((el) => el.name)),
);

const isSelected = (value: string) => {
	return (
		!!currentBase.value &&
		selection.value.has(viewRole(currentBase.value.name, value))
	);
};

const changedFor = (base: string, value: string) => {
	const name = viewRole(base, value);
	return selection.value.has(name) !== savedSelection.value.has(name);
};

const changed = (value: string) =>
	!!currentBase.value && changedFor(currentBase.value.name, value);

// Changed values, in every base
const changes = computed(() => {
	const result: Array<{ base: string; value: string; selected: boolean }> = [];
	for (const [base, list] of Object.entries(valuesByBase.value)) {
		for (const value of list) {
			if (changedFor(base, value)) {
				result.push({
					base,
					value,
					selected: selection.value.has(viewRole(base, value)),
				});
			}
		}
	}

	return result;
});

const changeCount = computed(() => changes.value.length);
const added = computed(() => changes.value.filter((el) => el.selected));
const removed = computed(() => changes.value.filter((el) => !el.selected));

// Groups whose list still has the permissions of a value that gets selected
const regainingGroups = computed(() => {
	const names = new Set(
		added.value.flatMap((el) => valueRoles(el.base, el.value)),
	);
	return allGroups.value
		.filter((group) => group.roles.some((role) => names.has(role)))
		.map((group) => group.name);
});

const selectedCount = computed(
	() => values.value.filter((el) => isSelected(el)).length,
);

const selectedText = computed(() => {
	const total = values.value.length;
	return `${selectedCount.value} of ${total} ${total === 1 ? 'value' : 'values'} selected`;
});

const shownValues = computed(() => {
	const text = filter.value?.toLowerCase() ?? '';
	return values.value.filter((value) => {
		if (text && !value.toLowerCase().includes(text)) {
			return false;
		}

		// Changed values stay, so a change can be undone where it was made
		if (show.value === 'selected') {
			return isSelected(value) || changed(value);
		}

		if (show.value === 'unselected') {
			return !isSelected(value) || changed(value);
		}

		return true;
	});
});

//====================================================
// Methods
//====================================================
const listText = (list: Array<{ base: string; value: string }>) =>
	list.map((el) => `${el.base}: ${el.value}`).join(', ');

/**
 * Saved selections of a base, from the permissions loaded once
 */
const baseMeta = (base: string) => {
	const prefix = `configurationModel.${base}.`;
	// Distinct values: the same permission can be stored twice
	const count = new Set(
		allRoles.value
			.map((el) => el.name)
			.filter((el) => el.startsWith(prefix) && el.endsWith('.view')),
	).size;
	const pending = changes.value.filter((el) => el.base === base).length;
	return pending > 0
		? `${count} selected · ${pending} unsaved`
		: `${count} selected`;
};

/**
 * getAllRoles
 */
const getAllRoles = async () => {
	rolesLoading.value = true;
	rolesError.value = false;

	try {
		const filter = {
			where: {
				name: { like: '^(configurationModel|constantVariable)\\.' },
			},
		};

		const response = await towerAxios.get(
			`Roles?filter=${JSON.stringify(filter, undefined, '')}`,
		);

		if (response.status === 200) {
			allRoles.value = response.data;
			// Later loads keep the unsaved changes
			if (!initialized) {
				resetSelection();
				initialized = true;
			}
		}

		const groups = await towerAxios.get('groups');
		if (groups.status === 200) {
			allGroups.value = groups.data;
		}
	} catch (e) {
		rolesError.value = true;
	}

	rolesLoading.value = false;
};

/**
 * Shows a base; changes in other bases are kept until saved or discarded
 */
const selectBase = (base: Base) => {
	detailOpen.value = true;
	if (base.name === currentBase.value?.name) {
		return;
	}

	currentBase.value = base;
	void getModels(base.name);
};

/**
 * The values of a base; ignored if another base was chosen meanwhile
 */
const getModels = async (base: string) => {
	values.value = [];
	modelsLoading.value = true;
	modelsError.value = false;

	try {
		const filter = {
			where: { base },
			order: 'name ASC',
		};

		const response = await towerAxios.get(
			`configurationModels?filter=${JSON.stringify(filter, undefined, '')}`,
		);

		if (currentBase.value?.name !== base) {
			return;
		}

		if (response.status === 200) {
			values.value = response.data.map((el: ConfigurationModel) => el.name);
			valuesByBase.value[base] = values.value;
		}
	} catch (e) {
		if (currentBase.value?.name === base) {
			modelsError.value = true;
		}
	}

	if (currentBase.value?.name === base) {
		modelsLoading.value = false;
	}
};

const toggle = (value: string) => {
	if (!currentBase.value) {
		return;
	}

	const name = viewRole(currentBase.value.name, value);
	const next = new Set(selection.value);
	if (next.has(name)) {
		next.delete(name);
	} else {
		next.add(name);
	}
	selection.value = next;
};

const resetSelection = () => {
	selection.value = new Set(
		allRoles.value
			.map((el) => el.name)
			.filter(
				(el) => el.startsWith('configurationModel.') && el.endsWith('.view'),
			),
	);
};

const discardChanges = () => {
	resetSelection();
};

/**
 * Creates the permissions of newly selected values and deletes those of
 * deselected ones. On a failure the rest of the changes are kept.
 */
const savePermissions = async () => {
	if (saving.value || changeCount.value === 0) {
		return;
	}

	saving.value = true;
	const toAdd = added.value.flatMap((el) => valueRoles(el.base, el.value));
	const toRemove = new Set(
		removed.value.flatMap((el) => valueRoles(el.base, el.value)),
	);
	const kept = new Set(selection.value);

	try {
		for (const name of toAdd) {
			if (!allRoles.value.some((el) => el.name === name)) {
				await towerAxios.post('/Roles', { name });
			}
		}

		for (const role of allRoles.value.filter((el) => toRemove.has(el.name))) {
			await towerAxios.delete(`/Roles/${role._id}`);
		}
	} catch (e) {
		await getAllRoles();
		selection.value = kept;

		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving permissions',
		});

		saving.value = false;
		return;
	}

	await getAllRoles();
	selection.value = kept;

	$q.notify({
		color: 'positive',
		position: 'top',
		message: 'Custom permissions saved successfully',
	});

	saving.value = false;
};

//====================================================
// Watch
//====================================================
watch(
	() => changeCount.value > 0,
	(current) => {
		if (current && !saving.value) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>
