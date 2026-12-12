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
	<div class="tower-master-detail">
		<unsaved-switch-dialog
			v-model="switchDialog"
			:can-save="changeCount > 0 && !saving"
			:current="`${currentBase?.name ?? ''} / ${currentSource ?? ''}`"
			:next="pendingSwitchName"
			@discard="discardAndSwitch"
			@save="saveAndSwitch"
		/>

		<!-- Bases, in their order -->
		<settings-entity-list
			v-show="!narrow || !detailOpen"
			:count-text="`${bases.length} ${bases.length === 1 ? 'base' : 'bases'}`"
			:error="promotionsError"
			:loading="promotionsLoading"
			:searchable="false"
			:shown="bases.length"
			:total="bases.length"
			empty-icon="sym_o_domain"
			empty-title="No configuration bases available."
			title="Bases"
			@retry="getPromotions"
		>
			<settings-entity-item
				v-for="base of bases"
				:key="base.name"
				:active="base.name === currentBase?.name"
				:icon="base.icon || 'sym_o_domain'"
				:meta="routesText(savedRouteCount(base.name))"
				:name="base.name"
				@select="requestSwitch({ base })"
			/>
		</settings-entity-list>

		<!-- The chosen base -->
		<section
			v-show="!narrow || detailOpen"
			aria-label="Base details"
			class="tower-detail"
		>
			<q-btn
				v-if="narrow"
				class="tw:self-start"
				flat
				icon="sym_o_arrow_back"
				label="All bases"
				no-caps
				@click="detailOpen = false"
			/>
			<empty-state
				v-if="!currentBase"
				icon="sym_o_domain"
				title="Select a base to manage its promotion routes."
			/>
			<template v-else>
				<header class="tower-entity-header tw:flex-wrap">
					<span class="tower-entity-header__avatar">
						<q-icon
							:name="currentBase.icon || 'sym_o_domain'"
							aria-hidden="true"
							size="1.5rem"
						/>
					</span>
					<div class="tw:flex-1 tw:min-w-0">
						<h2 :title="currentBase.name" class="tower-entity-header__name">
							{{ currentBase.name }}
						</h2>
						<div class="tower-entity-header__meta">{{ headerText }}</div>
					</div>
					<segmented-control
						v-model="mode"
						:options="[
							{ label: 'Edit routes', value: 'edit' },
							{ label: 'Overview', value: 'overview' },
						]"
						label="Presentation"
					/>
				</header>

				<div class="tower-detail__sections">
					<settings-section
						:description="
							mode === 'edit'
								? 'Define permitted promotion destinations for each source value of the selected base.'
								: `All promotion routes of ${currentBase.name}, by source value.`
						"
						icon="sym_o_trending_flat"
						title="Promotion routes"
					>
						<div v-if="valuesLoading" class="tower-entity-list__state">
							<q-spinner size="1.25rem" />
							<span>Loading values…</span>
						</div>
						<empty-state
							v-else-if="valuesError"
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
								@click="getValues(currentBase.name)"
							/>
						</empty-state>
						<empty-state
							v-else-if="values.length === 0 && baseRoutes.size === 0"
							icon="sym_o_inbox"
							title="This base does not contain any values."
						/>

						<!-- Edit routes: one source at a time -->
						<div v-else-if="mode === 'edit'" class="tower-route-editor-frame">
							<div class="tower-route-editor">
								<div class="tower-route-editor__from">
									<div
										id="tower-promote-from"
										class="tower-route-editor__label"
									>
										Promote from
									</div>
									<tower-select
										:model-value="currentSource"
										:options="sourceOptions"
										label="Source value"
										@update:model-value="requestSwitch({ source: $event })"
									/>
								</div>
								<q-icon
									aria-hidden="true"
									class="tower-route-editor__arrow"
									name="sym_o_arrow_forward"
									size="1.25rem"
								/>
								<div class="tower-route-editor__to">
									<div class="tower-route-editor__to-head">
										<div class="tower-route-editor__label">Promote to</div>
										<div v-if="currentSource" class="tower-route-editor__count">
											{{ allowedCount }} of {{ destinations.length }} allowed
										</div>
									</div>
									<empty-state
										v-if="!currentSource"
										icon="sym_o_arrow_selector_tool"
										title="Select a source value to configure its promotion destinations."
									/>
									<empty-state
										v-else-if="destinations.length === 0"
										icon="sym_o_block"
										title="No promotion destinations are available for this source."
									/>
									<template v-else>
										<q-input
											v-model="filter"
											aria-label="Filter destinations"
											clear-icon="sym_o_close"
											clearable
											dense
											outlined
											placeholder="Filter destinations..."
										>
											<template #prepend>
												<q-icon name="sym_o_search" size="1rem" />
											</template>
										</q-input>
										<segmented-control
											v-model="show"
											:options="[
												{ label: `All (${destinations.length})`, value: 'all' },
												{
													label: `Allowed (${allowedCount})`,
													value: 'allowed',
												},
												{
													label: `Not allowed (${destinations.length - allowedCount})`,
													value: 'notAllowed',
												},
											]"
											label="Show destinations"
										/>
										<div
											v-if="allowedCount === 0 && show === 'all' && !filter"
											class="tw:text-secondary tw:text-xs"
										>
											No promotion routes are configured for this source.
										</div>
										<empty-state
											v-if="shownDestinations.length === 0 && filter"
											icon="sym_o_search_off"
											title="No destinations match your filter."
										>
											<q-btn
												class="tower-btn-secondary"
												flat
												label="Clear filter"
												@click="filter = ''"
											/>
										</empty-state>
										<empty-state
											v-else-if="shownDestinations.length === 0"
											icon="sym_o_check_box_outline_blank"
											:title="
												show === 'allowed'
													? 'No destinations are allowed for this source.'
													: 'All destinations are allowed for this source.'
											"
										/>
										<div v-else class="tower-value-table">
											<div aria-hidden="true" class="tower-value-table__head">
												<span>Destination</span>
												<span>Changes</span>
											</div>
											<ul
												:aria-label="`Destinations of promotions from ${currentSource}`"
											>
												<li
													v-for="value of shownDestinations"
													:key="value"
													:class="{
														'tower-value-row--changed': changed(value),
													}"
													class="tower-value-row"
												>
													<label class="tower-value-row__main">
														<input
															:checked="draft.has(value)"
															:disabled="saving"
															class="tower-checkbox"
															type="checkbox"
															@change="toggle(value)"
														/>
														<span class="tower-value-row__name">{{
															value
														}}</span>
													</label>
													<span
														v-if="!values.includes(value)"
														class="tower-value-row__note"
														>No longer a value of {{ currentBase.name }}</span
													>
													<span v-if="changed(value)" class="tower-pending">{{
														draft.has(value) ? 'Route added' : 'Route removed'
													}}</span>
												</li>
											</ul>
										</div>
									</template>
								</div>
							</div>
						</div>

						<!-- Overview: every route of the base -->
						<div v-else class="tower-route-overview tw:w-full">
							<div class="tower-permissions__toolbar tw:flex-wrap">
								<q-input
									v-model="overviewFilter"
									aria-label="Filter sources"
									class="tw:flex-1 tw:min-w-60"
									clear-icon="sym_o_close"
									clearable
									dense
									outlined
									placeholder="Filter sources..."
								>
									<template #prepend>
										<q-icon name="sym_o_search" size="1rem" />
									</template>
								</q-input>
								<segmented-control
									v-model="overviewShow"
									:options="[
										{
											label: `With routes (${sourcesWithRoutes})`,
											value: 'routes',
										},
										{
											label: `All sources (${overviewSources.length})`,
											value: 'all',
										},
									]"
									label="Show sources"
								/>
							</div>
							<empty-state
								v-if="sourcesWithRoutes === 0 && overviewShow === 'routes'"
								icon="sym_o_trending_flat"
								title="No promotion routes are configured for this base."
							/>
							<empty-state
								v-else-if="shownSources.length === 0"
								icon="sym_o_search_off"
								title="No sources match your filter."
							>
								<q-btn
									class="tower-btn-secondary"
									flat
									label="Clear filter"
									@click="overviewFilter = ''"
								/>
							</empty-state>
							<ul
								v-else
								:aria-label="`Promotion routes of ${currentBase.name}`"
							>
								<li
									v-for="source of shownSources"
									:key="source.name"
									class="tower-route-source"
								>
									<div class="tower-route-source__head">
										<span class="tower-route-source__name">{{
											source.name
										}}</span>
										<span class="tower-route-source__count">{{
											routesText(source.routes.length)
										}}</span>
										<q-btn
											:aria-label="`Edit routes from ${source.name}`"
											class="tower-btn-secondary tw:ml-auto"
											flat
											label="Edit routes"
											no-caps
											padding="xs sm"
											@click="
												requestSwitch({ source: source.name, edit: true })
											"
										/>
									</div>
									<ul
										v-if="source.routes.length > 0 || source.removed.length > 0"
										class="tower-route-source__routes"
									>
										<li v-for="to of source.routes" :key="to">
											<q-icon
												aria-hidden="true"
												name="sym_o_arrow_forward"
												size="0.875rem"
											/>
											<span class="tw:sr-only">to</span>
											<span>{{ to }}</span>
											<span
												v-if="source.added.includes(to)"
												class="tower-pending"
												>Route added</span
											>
										</li>
										<li
											v-for="to of source.removed"
											:key="to"
											class="tower-route-source__removed"
										>
											<q-icon
												aria-hidden="true"
												name="sym_o_arrow_forward"
												size="0.875rem"
											/>
											<span class="tw:sr-only">to</span>
											<span class="tw:line-through">{{ to }}</span>
											<span class="tower-pending">Route removed</span>
										</li>
									</ul>
									<div v-else class="tower-route-source__none">
										No destinations configured.
									</div>
								</li>
							</ul>
						</div>
					</settings-section>

					<div class="tower-hierarchy__info">
						<q-icon aria-hidden="true" name="sym_o_info" size="1rem" />
						<span
							>A version marked for promotion in a configuration with the source
							value is offered under Promotion candidates in configurations with
							the destination value, when their other base values match. Routes
							go one way only.</span
						>
					</div>
				</div>
			</template>
			<save-panel
				v-if="changeCount > 0 || saving"
				:change-count="changeCount"
				:context="`${currentBase?.name ?? ''} · from ${currentSource ?? ''}`"
				:loading="saving"
				:save-enabled="changeCount > 0"
				class="tower-detail__save"
				discardable
				@discard="discardChanges"
				@save-clicked="save()"
			/>
		</section>
	</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, Ref, watch } from 'vue';
import { Base } from 'components/bases/base';
import TowerSelect from 'components/basic/towerSelect.vue';
import { basesStore } from 'stores/bases';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import { towerAxios } from 'boot/axios';
import { useQuasar } from 'quasar';
import { Promotion } from 'pages/settings/types/promotion';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import UnsavedSwitchDialog from 'components/settings/unsavedSwitchDialog.vue';
import { navigationStore } from 'stores/navigation';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const basesSt = basesStore();
const navigationSt = navigationStore();

//====================================================
// Data
//====================================================
// Every promotion, read in one request: one document per base and source
const promotions: Ref<Array<Promotion>> = ref([]);
const promotionsLoading = ref(false);
const promotionsError = ref(false);

const currentBase: Ref<Base | null> = ref(null);
const values: Ref<Array<string>> = ref([]);
const valuesLoading = ref(false);
const valuesError = ref(false);

const currentSource: Ref<string | null> = ref(null);
// Destinations of the current source, as edited
const draft: Ref<Set<string>> = ref(new Set());

const mode = ref('edit');
const filter = ref('');
const show = ref('all');
// Rows changed while a filter is on stay until the filter changes
const sticky: Ref<Set<string>> = ref(new Set());
const overviewFilter = ref('');
const overviewShow = ref('routes');

const saving = ref(false);

const switchDialog = ref(false);
const pendingSwitch: Ref<{
	base?: Base;
	source?: string;
	edit?: boolean;
} | null> = ref(null);

const narrow = computed(() => $q.screen.width < 1100);
const detailOpen = ref(false);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await getPromotions();
});

//====================================================
// Computed
//====================================================
const bases = computed(() => basesSt.getBases);

// Saved routes of a base, by source; the first document of a source counts
const routesOf = (base: string) => {
	const result = new Map<string, Promotion>();
	for (const promotion of promotions.value) {
		if (promotion.base === base && !result.has(promotion.fromModel)) {
			result.set(promotion.fromModel, promotion);
		}
	}
	return result;
};

const baseRoutes = computed(() =>
	currentBase.value
		? routesOf(currentBase.value.name)
		: new Map<string, Promotion>(),
);

const savedRouteCount = (base: string) => {
	let count = 0;
	for (const promotion of routesOf(base).values()) {
		count += new Set(promotion.toModels).size;
	}
	return count;
};

const savedDestinations = computed(
	() =>
		new Set<string>(
			currentSource.value
				? (baseRoutes.value.get(currentSource.value)?.toModels ?? [])
				: [],
		),
);

const sourceOptions = computed(() => {
	const result = new Set(values.value);
	for (const source of baseRoutes.value.keys()) {
		result.add(source);
	}
	return [...result];
});

// Every value but the source itself, as before, and saved destinations that are no longer values
const destinations = computed(() => {
	const result = values.value.filter((el) => el !== currentSource.value);
	for (const saved of savedDestinations.value) {
		if (!result.includes(saved)) {
			result.push(saved);
		}
	}
	return result;
});

const allowedCount = computed(
	() => destinations.value.filter((el) => draft.value.has(el)).length,
);

const shownDestinations = computed(() => {
	const lower = (filter.value ?? '').toLowerCase();
	return destinations.value.filter((el) => {
		if (lower && !el.toLowerCase().includes(lower)) {
			return false;
		}
		if (show.value === 'all' || sticky.value.has(el)) {
			return true;
		}
		return (show.value === 'allowed') === draft.value.has(el);
	});
});

const added = computed(() =>
	[...draft.value].filter((el) => !savedDestinations.value.has(el)),
);
const removed = computed(() =>
	[...savedDestinations.value].filter((el) => !draft.value.has(el)),
);
const changeCount = computed(() => added.value.length + removed.value.length);

const routesText = (count: number) =>
	promotionsError.value || promotionsLoading.value
		? ''
		: `${count} ${count === 1 ? 'route' : 'routes'}`;

const headerText = computed(() => {
	if (!currentBase.value) {
		return '';
	}
	const count = savedRouteCount(currentBase.value.name);
	const text = `${count} configured promotion ${count === 1 ? 'route' : 'routes'}`;
	return changeCount.value > 0
		? `${text} · ${changeCount.value} unsaved ${changeCount.value === 1 ? 'change' : 'changes'}`
		: text;
});

// The overview shows the routes being edited too
const overviewSources = computed(() =>
	sourceOptions.value.map((name) => {
		const saved = baseRoutes.value.get(name)?.toModels ?? [];
		if (name !== currentSource.value) {
			return { name, routes: [...new Set(saved)], added: [], removed: [] };
		}
		return {
			name,
			routes: destinations.value.filter((el) => draft.value.has(el)),
			added: added.value,
			removed: removed.value,
		};
	}),
);

const sourcesWithRoutes = computed(
	() =>
		overviewSources.value.filter(
			(el) => el.routes.length > 0 || el.removed.length > 0,
		).length,
);

const shownSources = computed(() => {
	const lower = (overviewFilter.value ?? '').toLowerCase();
	return overviewSources.value.filter(
		(el) =>
			(!lower || el.name.toLowerCase().includes(lower)) &&
			(overviewShow.value === 'all' ||
				el.routes.length > 0 ||
				el.removed.length > 0),
	);
});

const pendingSwitchName = computed(() => {
	const next = pendingSwitch.value;
	if (!next) {
		return '';
	}
	return next.base
		? next.base.name
		: `${currentBase.value?.name} / ${next.source}`;
});

//====================================================
// Methods
//====================================================
const getPromotions = async () => {
	promotionsLoading.value = true;
	promotionsError.value = false;

	try {
		const response = await towerAxios.get('/promotions');
		if (response.status === 200) {
			promotions.value = response.data;
		}
	} catch (e) {
		promotionsError.value = true;
	}

	promotionsLoading.value = false;
};

const getValues = async (base: string) => {
	values.value = [];
	valuesLoading.value = true;
	valuesError.value = false;

	try {
		const filter = { where: { base }, order: 'name ASC' };
		const response = await towerAxios.get(
			`/configurationModels?filter=${JSON.stringify(filter, undefined, '')}`,
		);

		// Another base was chosen meanwhile
		if (currentBase.value?.name !== base) {
			return;
		}

		if (response.status === 200) {
			values.value = response.data.map((el: ConfigurationModel) => el.name);
		}
	} catch (e) {
		if (currentBase.value?.name === base) {
			valuesError.value = true;
		}
	}

	if (currentBase.value?.name === base) {
		valuesLoading.value = false;
	}
};

const resetDraft = () => {
	draft.value = new Set(savedDestinations.value);
	sticky.value = new Set();
};

/**
 * Opens a base or a source; unsaved changes are saved or discarded first
 */
const requestSwitch = (next: {
	base?: Base;
	source?: string;
	edit?: boolean;
}) => {
	if (next.base) {
		detailOpen.value = true;
	}

	const sameBase = !next.base || next.base.name === currentBase.value?.name;
	const sameSource =
		next.source === undefined || next.source === currentSource.value;
	if (sameBase && sameSource) {
		if (next.edit) {
			mode.value = 'edit';
		}
		return;
	}

	if (changeCount.value > 0) {
		pendingSwitch.value = next;
		switchDialog.value = true;
		return;
	}

	applySwitch(next);
};

const applySwitch = (next: {
	base?: Base;
	source?: string;
	edit?: boolean;
}) => {
	if (next.base && next.base.name !== currentBase.value?.name) {
		currentBase.value = next.base;
		currentSource.value = null;
		overviewFilter.value = '';
		void getValues(next.base.name);
	}

	if (next.source !== undefined) {
		currentSource.value = next.source;
	}

	if (next.edit) {
		mode.value = 'edit';
	}

	resetDraft();
};

const discardAndSwitch = () => {
	const next = pendingSwitch.value;
	pendingSwitch.value = null;
	if (next) {
		applySwitch(next);
	}
};

const saveAndSwitch = async () => {
	const next = pendingSwitch.value;
	pendingSwitch.value = null;
	if ((await save()) && next) {
		applySwitch(next);
	}
};

const discardChanges = () => {
	resetDraft();
};

const changed = (value: string) =>
	draft.value.has(value) !== savedDestinations.value.has(value);

const toggle = (value: string) => {
	const result = new Set(draft.value);
	if (result.has(value)) {
		result.delete(value);
	} else {
		result.add(value);
	}
	draft.value = result;
	if (show.value !== 'all') {
		sticky.value = new Set([...sticky.value, value]);
	}
};

/**
 * Saves the routes of the current source in its promotion document, as before
 */
const save = async () => {
	const base = currentBase.value?.name;
	const source = currentSource.value;
	if (saving.value || changeCount.value === 0 || !base || !source) {
		return false;
	}

	saving.value = true;
	const existing = baseRoutes.value.get(source);
	const promotion: Promotion = {
		base,
		fromModel: source,
		toModels: destinations.value.filter((el) => draft.value.has(el)),
	};

	try {
		if (existing?._id) {
			await towerAxios.patch(`/promotions/${existing._id}`, {
				...promotion,
				_id: existing._id,
			});
		} else {
			await towerAxios.post('/promotions', promotion);
		}
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving promotions data',
		});
		saving.value = false;
		return false;
	}

	await getPromotions();
	// The changes made while saving are kept
	const kept = new Set(draft.value);
	resetDraft();
	if (
		promotion.toModels.length === kept.size &&
		promotion.toModels.every((el) => kept.has(el))
	) {
		draft.value = new Set(savedDestinations.value);
	} else {
		draft.value = kept;
	}

	$q.notify({
		color: 'positive',
		position: 'top',
		message: 'Promotion routes saved successfully',
	});

	saving.value = false;
	return true;
};

//====================================================
// Watch
//====================================================
watch([filter, show, currentSource], () => {
	sticky.value = new Set();
});

watch(
	() => changeCount.value > 0,
	(current) => {
		if (current) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>
