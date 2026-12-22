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
	<q-dialog v-model="commentsDialog" persistent>
		<q-card class="tw:min-w-[30%]">
			<q-card-section>
				<div class="text-h6">Comment your changes</div>
			</q-card-section>
			<q-card-section class="tw:max-h-[70vh] tw:overflow-auto">
				<q-input
					aria-required="true"
					type="textarea"
					color="secondary"
					v-model="comment"
					autogrow
					label="Comment"
				/>
			</q-card-section>
			<q-card-actions align="right">
				<q-btn v-close-popup color="secondary" flat label="Cancel" />
				<q-btn
					v-close-popup
					flat
					label="Save"
					@click="saveConfiguration"
					:disable="!comment"
				/>
			</q-card-actions>
		</q-card>
	</q-dialog>
	<q-dialog v-model="promotionCandidatesDialog" persistent>
		<q-card class="tw:min-w-[30%]">
			<q-card-section>
				<div class="text-h6">Promotion Candidates</div>
			</q-card-section>

			<q-card-section
				v-if="promotionCandidatesCategories"
				class="tw:max-h-[70vh] tw:overflow-auto"
			>
				<template
					v-for="promoteCandidateKey of promotionCandidatesCategories.keys()"
					:key="promoteCandidateKey"
				>
					<q-expansion-item
						class="tw:bg-workspace"
						expand-separator
						dense
						:label="promoteCandidateKey"
					>
						<q-separator></q-separator>
						<q-list separator>
							<q-item
								clickable
								:active="activePromotionCandidate === promotionCandidate.id"
								v-for="promotionCandidate of promotionCandidatesCategories.get(
									promoteCandidateKey,
								)"
								:key="promotionCandidate.id"
								active-class="tw:text-ink tw:font-bold"
								@click="setActivePromotionCandidate(promotionCandidate.id)"
							>
								<q-item-section avatar>
									<q-icon
										:name="
											activePromotionCandidate === promotionCandidate.id
												? 'sym_o_check'
												: 'sym_o_check_box_outline_blank'
										"
										class="heavy"
										:color="
											activePromotionCandidate === promotionCandidate.id
												? 'positive'
												: undefined
										"
										size="sm"
									/>
								</q-item-section>
								<q-item-section class="tw:grow">
									Version {{ promotionCandidate.configuration.version }},
									{{
										new Date(
											promotionCandidate.configuration?.effectiveDate,
										).toLocaleString()
									}}
								</q-item-section>
								<q-item-section
									side
									@click="
										(event: MouseEvent) =>
											showPromotionCandidatePreviewDialog(
												event,
												promotionCandidate.configuration,
											)
									"
								>
									<q-btn aria-label="Preview" flat padding="0.25rem">
										<q-icon name="sym_o_find_in_page" size="sm" />
										<q-tooltip>Preview</q-tooltip>
									</q-btn>
								</q-item-section>
							</q-item>
						</q-list>
					</q-expansion-item>
				</template>
			</q-card-section>

			<q-card-actions align="right">
				<q-btn v-close-popup color="secondary" flat label="Cancel" />
				<q-btn
					v-close-popup
					flat
					label="Promote"
					@click="promote"
					:disable="!activePromotionCandidate"
				/>
			</q-card-actions>
		</q-card>
	</q-dialog>
	<q-dialog v-model="promotionCandidatesPreviewDialog">
		<q-card class="tw:min-w-[30%]">
			<q-card-section>
				<div class="text-h6">Preview {{ previewLabel }}</div>
			</q-card-section>

			<q-card-section class="tw:max-w-[90vw] tw:max-h-[70vh] tw:overflow-auto">
				<div class="tw:grid tw:grid-cols-2 tw:gap-3">
					<template
						v-for="variable of promotionCandidatePreviewConfig?.variables"
						:key="variable.name"
					>
						<div class="fullWordWrap">{{ variable.name }}</div>
						<div class="fullWordWrap">{{ variable.value }}</div>
					</template>
				</div>
			</q-card-section>

			<q-card-actions align="right">
				<q-btn v-close-popup color="secondary" flat label="Close preview" />
			</q-card-actions>
		</q-card>
	</q-dialog>
	<div
		class="tower-variables-frame tw:flex-1 tw:min-h-0 tw:min-w-0 tw:max-h-full"
	>
		<div
			class="tower-variables-layout tw:flex tw:flex-1 tw:min-h-0 tw:max-h-full"
		>
			<q-card
				class="tower-data-card__body tower-variables tw:flex tw:flex-col tw:flex-1 tw:min-h-0 tw:max-h-full"
				flat
			>
				<q-inner-loading :showing="loading">
					<q-spinner-clock color="secondary" size="3em" />
					<div class="tw:mt-3">Please wait, loading...</div>
				</q-inner-loading>
				<conflict-notice
					v-if="conflict"
					:conflict="conflict"
					:saving="saving"
					@keep-mine="saveConfiguration(conflict.current)"
					@load-theirs="loadNewerVersion"
				/>
				<delivery-notice
					v-if="delivery"
					:deliveries="delivery.items"
					:version="delivery.version"
					@dismiss="delivery = null"
				/>
				<empty-state
					v-if="loadError && !loading"
					error
					icon="sym_o_error"
					text="Nothing was changed. Check your connection and try again."
					title="This configuration could not be loaded"
				>
					<q-btn
						class="tower-btn-secondary"
						flat
						icon="sym_o_refresh"
						label="Try again"
						@click="getConfiguration"
					/>
				</empty-state>
				<empty-state
					v-else-if="
						isEmpty &&
						!adding &&
						!filter &&
						configurationWithCurrentArchive.length === 0
					"
					:text="
						userCanModify
							? 'This configuration does not contain any variables.'
							: 'This configuration does not contain any variables, and you cannot add them.'
					"
					title="No variables yet"
				>
					<q-btn
						v-if="userCanModify"
						class="tw:bg-action"
						flat
						icon="sym_o_add"
						label="Add first variable"
						@click="startAdding"
					/>
				</empty-state>
				<empty-state
					v-else-if="
						configurationWithCurrentArchive.length === 0 && !loading && filter
					"
					:title="`No variables match “${filter}”`"
					icon="sym_o_search_off"
					text="Try another filter, or clear it to see every variable."
				>
					<q-btn
						class="tower-btn-secondary"
						flat
						label="Clear filter"
						@click="emit('clearFilter')"
					/>
				</empty-state>
				<div
					v-if="
						!loading &&
						!loadError &&
						grouping.ready.value &&
						(configurationWithCurrentArchive.length > 0 ||
							configurationVariablesArchive.length > 0 ||
							adding)
					"
					:class="{
						'tw:flex-1':
							configurationWithCurrentArchive.length > 0 ||
							configurationVariablesArchive.length > 0 ||
							!!filter,
					}"
					class="tw:w-full tw:flex tw:flex-col tw:min-h-0"
				>
					<new-configuration-variable-panel
						v-if="userCanModify && adding"
						ref="newVariablePanel"
						:existing-variable-names="configurationVariableNames as string[]"
						class="tw:flex-none"
						@addNewVariable="addNewVariable"
						@close="adding = false"
					/>
					<!-- Validation summary: the current state, until every error is fixed -->
					<div
						v-if="invalidRows.length > 0 && !loading"
						aria-label="Validation errors"
						class="tower-validation-summary"
						role="region"
					>
						<div class="tw:flex tw:items-center tw:gap-2">
							<q-icon class="tw:flex-none" name="sym_o_error" size="1.125rem" />
							<div aria-live="polite" class="tw:flex-1 tw:min-w-0">
								<span class="tw:font-semibold">{{ errorCountText }}</span>
								<span class="tower-validation-summary__text">
									· Fix before saving.</span
								>
							</div>
							<q-btn
								v-if="invalidRows.length === 1"
								class="tower-validation-summary__link"
								flat
								icon-right="sym_o_arrow_downward"
								label="Go to error"
								no-caps
								padding="xs sm"
								@click="goToError(0)"
							/>
							<template v-else>
								<span class="tw:text-xs"
									>{{ errorPosition + 1 }} of {{ invalidRows.length }}</span
								>
								<q-btn
									aria-label="Previous error"
									class="tower-validation-summary__btn"
									flat
									icon="sym_o_keyboard_arrow_up"
									padding="2px"
									round
									@click="goToError(errorPosition - 1)"
								/>
								<q-btn
									aria-label="Next error"
									class="tower-validation-summary__btn"
									flat
									icon="sym_o_keyboard_arrow_down"
									padding="2px"
									round
									@click="goToError(errorPosition + 1)"
								/>
							</template>
						</div>
						<div
							v-if="invalidRows.length > 1"
							class="tw:flex tw:items-center tw:gap-3 tw:mt-1 tw:pl-6.5"
						>
							<span class="tower-validation-summary__text tw:flex-1 tw:min-w-0">
								<template v-if="visitedError">
									Selected error:
									<span class="tower-mono">{{ visitedError }}</span>
								</template>
							</span>
							<q-toggle
								v-model="onlyInvalid"
								dense
								label="Show only invalid variables"
							/>
						</div>
					</div>
					<div
						v-if="
							configurationWithCurrentArchive.length > 0 &&
							grouping.view.value === 'table'
						"
						class="tower-table-header tower-variable-grid tw:w-full tw:items-center tw:px-2 tw:gap-3 tw:flex-none"
					>
						<div>Name</div>
						<div class="tw:flex tw:gap-2 tw:items-center tw:min-w-0">
							<div class="tower-row__type tw:flex-none tw:pl-2.5">Type</div>
							<div class="tw:pl-2.5 tw:flex-1">Value</div>
							<div class="tower-row__actions">
								<span class="sr-only">Actions</span>
							</div>
						</div>
					</div>
					<empty-state
						v-if="
							configurationWithCurrentArchive.length === 0 &&
							configurationVariablesArchive.length > 0 &&
							!loading &&
							!filter &&
							!adding
						"
						text="Every variable was removed in the latest version. Earlier versions are in the history."
						title="No variables in the latest version"
					>
						<q-btn
							class="tower-btn-secondary"
							flat
							icon="sym_o_history"
							label="Open history"
							@click="toggleHistory"
						/>
					</empty-state>
					<variable-treegrid
						v-else-if="
							grouping.view.value === 'tree' &&
							configurationWithCurrentArchive.length > 0
						"
						ref="treegrid"
						:aria-busy="saving"
						:class="{ 'tower-treegrid--saving': saveBarShown }"
						:columns="4"
						:counts="tree.counts.value"
						:expanded="tree.expanded.value"
						:highlighted="highlighted"
						:inert="saving"
						label="Variables"
						:nodes="tree.nodes.value"
						:separator="grouping.separator.value"
						@toggle="(id, open) => tree.setExpanded([id], open)"
					>
						<template #header>
							<div
								class="tower-table-header tower-variable-grid tw:w-full tw:items-center tw:px-2 tw:gap-3"
							>
								<div class="tw:flex tw:items-center" role="columnheader">
									<span class="tw:flex-1">Name</span>
									<template v-if="tree.hasGroups.value">
										<q-btn
											aria-label="Expand all groups"
											flat
											icon="sym_o_unfold_more"
											padding="2px"
											@click="tree.expandAll"
										>
											<q-tooltip :delay="500">Expand all groups</q-tooltip>
										</q-btn>
										<q-btn
											aria-label="Collapse all groups"
											flat
											icon="sym_o_unfold_less"
											padding="2px"
											@click="tree.collapseAll"
										>
											<q-tooltip :delay="500">Collapse all groups</q-tooltip>
										</q-btn>
									</template>
								</div>
								<div class="tw:flex tw:gap-2 tw:items-center tw:min-w-0">
									<div
										class="tower-row__type tw:flex-none tw:pl-2.5"
										role="columnheader"
									>
										Type
									</div>
									<div class="tw:pl-2.5 tw:flex-1" role="columnheader">
										Value
									</div>
									<div class="tower-row__actions" role="columnheader">
										<span class="sr-only">Actions</span>
									</div>
								</div>
							</div>
						</template>
						<template #variable="{ node, tabbable }">
							<configuration-variable-row
								v-for="row of treeRow(node.id)"
								:key="row.name"
								v-model:type="row.type"
								v-model:value="row.value"
								v-model:value-key="row.valueKey"
								:allow-delete="!row.addIfAbsent && userCanModify"
								cells
								:current-archive="latestByName.get(row.name)"
								:deleted="row.deleted"
								:error="row.error"
								:constant-forced="!!row.forced"
								:forced="row.forced || !userCanModify"
								:grid="2"
								:is-constant-variable="row.constantVariable"
								:name="row.name"
								:source-base="row.sourceBase"
								:source-model="row.sourceModel"
								:source="row.source"
								:reveal-source="row.revealSource"
								:value-state="row.valueState"
								@addVariable="addFromTree(node.id, $event)"
								@password-unreadable="markPasswordUnreadable"
								@removeVariable="removeFromTree(node.id, $event)"
							>
								<template #name>
									<treegrid-name
										:node="node"
										:separator="grouping.separator.value"
										:tabbable="tabbable"
									/>
								</template>
							</configuration-variable-row>
						</template>
					</variable-treegrid>
					<q-intersection
						:class="{ 'tower-variables__list--saving': saveBarShown }"
						class="tw:overflow-auto tw:flex-1 tw:min-h-0"
						:aria-busy="saving"
						:inert="saving"
						transition="fade"
						v-else-if="grouping.view.value === 'table'"
					>
						<q-intersection
							v-for="row of configurationWithCurrentArchive"
							:key="row.name"
							:class="{ 'tower-row-highlight': highlighted === row.name }"
							:data-variable="row.name"
							once
							class="tower-configuration-row"
						>
							<configuration-variable-row
								v-model:type="row.type"
								v-model:value="row.value"
								v-model:value-key="row.valueKey"
								:allow-delete="!row.addIfAbsent && userCanModify"
								:current-archive="latestByName.get(row.name)"
								:deleted="row.deleted"
								:error="row.error"
								:constant-forced="!!row.forced"
								:forced="row.forced || !userCanModify"
								:grid="2"
								:is-constant-variable="row.constantVariable"
								:name="row.name"
								:source-base="row.sourceBase"
								:source-model="row.sourceModel"
								:source="row.source"
								:reveal-source="row.revealSource"
								:value-state="row.valueState"
								@addVariable="addNewVariable"
								@password-unreadable="markPasswordUnreadable"
								@removeVariable="removeVariable"
							/>
						</q-intersection>
					</q-intersection>
					<!-- Over the end of the list, which leaves room to scroll past it -->
					<div v-if="userCanModify" class="tower-variables__save">
						<transition
							enter-active-class="animated fadeIn"
							leave-active-class="animated fadeOut"
						>
							<save-panel
								v-if="!loading"
								:blocked-text="blockedText"
								:loading="saving"
								:change-count="changeCount"
								:save-enabled="isDifferent && !loading && !saving"
								@saveClicked="
									commentNeeded ? showCommentsDialog() : saveConfiguration()
								"
							/>
						</transition>
					</div>
				</div>
			</q-card>
			<history-panel
				v-if="historyOpen"
				ref="historyPanel"
				v-model="version"
				:can-modify="userCanModify"
				:current-variables="configurationVariables?.variables ?? []"
				:loading="historyLoading"
				:error="historyError"
				:restorable="differentThanShownVersion"
				:show-promote="true"
				:versions="configurationVariablesArchive"
				class="tw:flex-none"
				:context-label="contextLabel"
				:unsaved="isDifferent"
				@close="historyOpen = false"
				@locate="locateVariable"
				@retry="versionChanged(version)"
				@promote="promoteConfiguration"
				@restore="fullRevert"
			/>
			<deliveries-panel
				v-if="deliveriesOpen"
				ref="deliveriesPanel"
				:bases="deliveryBases"
				:can-redeliver="userCanModify"
				:version="versionSummary?.version"
				class="tw:flex-none"
				@close="deliveriesOpen = false"
			/>
		</div>
	</div>
</template>

<script lang="ts" setup>
import {
	keepsSaved,
	needsNewValue,
	passwordsBlockedText,
	savedVariable,
} from 'components/configuration/passwords';
import { filterVariableRows } from 'components/configuration/filterVariableRows';
import DeliveryNotice from 'components/configuration/deliveryNotice.vue';
import { Delivery } from 'components/configuration/delivery';
import ConflictNotice from 'components/configuration/conflictNotice.vue';
import { changesBetween, Conflict } from 'components/configuration/conflict';
import { computed, nextTick, onBeforeMount, Ref, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { basesStore } from 'stores/bases';
import {
	ConfigurationModel,
	ConfigurationModelRule,
} from 'components/configurationModel/configurationModel';
import {
	Configuration,
	ConfigurationVariable,
	ConfigurationVariableToDisplay,
} from 'components/configuration/configuration';
import { towerAxios } from 'boot/axios';
import {
	ConfigurationVariableType,
	ConstantVariableValueToDisplay,
	valueAsString,
	valueConverter,
} from 'components/constantVariables/constantVariable';
import ConfigurationVariableRow from 'components/configuration/configurationVariableRow.vue';
import NewConfigurationVariablePanel from 'components/configuration/newConfigurationVariablePanel.vue';
import HistoryPanel from 'components/configuration/historyPanel.vue';
import DeliveriesPanel from 'components/configuration/deliveriesPanel.vue';
import VariableTreegrid from 'components/treegrid/variableTreegrid.vue';
import TreegridName from 'components/treegrid/treegridName.vue';
import { useVariableTree } from 'components/treegrid/useVariableTree';
import { useVariableGrouping } from 'components/configuration/useVariableGrouping';
import type { GroupingView } from 'components/configuration/groupingPreferences';
import EmptyState from 'components/basic/emptyState.vue';
import SavePanel from 'components/basic/savePanel.vue';
import { Import } from 'components/models';
import {
	exportedFile,
	importedVariables,
	ImportError,
} from 'components/configuration/variablesFile';
import { userStore } from 'stores/user';
import { navigationStore } from 'stores/navigation';
import { pathValuesKey } from 'components/navigator/configurationPath';
import { v4 as uuidv4 } from 'uuid';
import { AxiosError } from 'axios';
import { cloneDeep, isNil } from 'lodash';
//====================================================
// Const
//====================================================
const $q = useQuasar();
const baseSt = basesStore();
const userSt = userStore();
// Deliveries started by the last save
const delivery: Ref<{
	version: number | undefined;
	items: Array<Delivery>;
} | null> = ref(null);
const navigationSt = navigationStore();
// A save refused because another version was saved meanwhile
const conflict: Ref<Conflict | null> = ref(null);

//====================================================
// Props
//====================================================
interface configurationPanelProps {
	configModel: Array<ConfigurationModel>;
	filter: string | null;
	showDiff: boolean;
}

const props = withDefaults(defineProps<configurationPanelProps>(), {
	configModel: () => [],
	filter: '',
	showDiff: true,
});

//====================================================
// Data
//====================================================
const loading = ref(false);
// The first load ended, with the variables or with an error
const loaded = ref(false);
const configurationVariables: Ref<Configuration | null> = ref(null);
const configurationVariablesArchive: Ref<Array<Configuration>> = ref([]);
const constVariables: Ref<Array<ConstantVariableValueToDisplay>> = ref([]);

const configurationModelRules: Ref<Array<ConfigurationModelRule>> = ref([]);

const hasErrors = ref(false);
// Saving keeps the table in view, locked, while the bar says so
const saving = ref(false);

const version = ref(-1);

const localPromotionCandidates: Ref<Array<Configuration>> = ref([]);

const promotionCandidatesDialog = ref(false);
const activePromotionCandidate = ref('');
const promotionCandidatesPreviewDialog = ref(false);
const promotionCandidatePreviewConfig: Ref<Configuration | null> = ref(null);

const commentsDialog = ref(false);

// The form adding a variable is open
const adding = ref(false);

// The history panel is open, and an earlier version is being loaded in it
const historyOpen = ref(false);
// The deliveries panel is open, in the place of the history
const deliveriesOpen = ref(false);
const historyLoading = ref(false);
const historyError = ref(false);

// The last attempt to load the configuration failed
const loadError = ref(false);
const newVariablePanel: Ref<InstanceType<
	typeof NewConfigurationVariablePanel
> | null> = ref(null);
const comment = ref('');

let currentConfigurationFilter: any = {};

//====================================================
// beforeMounted
//====================================================
onBeforeMount(async () => {
	await getConfiguration();
});

//====================================================
// Emits
//====================================================
const emit = defineEmits(['update:promotionCandidates', 'clearFilter']);

// The page shows the button of promotion candidates only when there are some
watch(localPromotionCandidates, (candidates) => {
	emit('update:promotionCandidates', candidates);
});

//====================================================
// Computed
//====================================================
/**
 * Computed variable that generates and categorizes promotion candidate configurations.
 *
 * This variable computes a mapping of categorized promotion candidates based on the input data.
 * It processes the `localPromotionCandidates` against `configModel` to create groups of candidate
 * configurations under specific category keys. Each candidate configuration includes an ID, base,
 * name, and details of the candidate's full configuration.
 *
 * The computed value is derived as follows:
 * - If `localPromotionCandidates` is not empty, for each candidate, the function iterates through
 *   `configModel` to categorize candidates based on a composed key (`[value] [base]`).
 * - If a category for the key exists, the corresponding candidate is added to the category.
 * - If the category does not exist, a new category is created with the candidate added to it.
 * - Each candidate configuration includes a unique ID generated using `uuidv4`, the base property,
 *   corresponding name, and the raw candidate configuration.
 * - If `localPromotionCandidates` is empty, the computed value is `null`.
 *
 * @return {Map<string, Array<any>> | null} A map object where keys represent categories and values
 * represent arrays of promotion candidate configurations, or null if no candidates are available.
 */
const promotionCandidatesCategories = computed(() => {
	if (localPromotionCandidates.value.length > 0) {
		const all = new Map<string, Array<any>>();

		localPromotionCandidates.value.forEach((promote: any) => {
			props.configModel.forEach((model) => {
				if (promote[model.base] !== model.name) {
					const key = `${promote[model.base]} ${model.base}`;

					if (all.has(key)) {
						all.get(key)?.push({
							id: uuidv4(),
							base: model.base,
							name: promote[model.base],
							configuration: promote,
						});
					} else {
						all.set(key, [
							{
								id: uuidv4(),
								base: model.base,
								name: promote[model.base],
								configuration: promote,
							},
						]);
					}
				}
			});
		});

		return all;
	}

	return null;
});

/**
 * A computed property that evaluates whether a comment is required based on the `configModel` property
 * in the `props` object. The computation iterates through the elements of `configModel` and determines
 * if any of the elements have their `options.forceComment` property set to `true`.
 *
 * The result will be `true` if at least one element in `configModel` meets the condition; otherwise, `false`.
 *
 * Dependencies:
 * - `props.configModel`: An array where each element is inspected to check the `forceComment` property.
 *
 * Returns:
 * - {boolean} `true` if a comment is needed as determined by the `forceComment` property of an element in `configModel`.
 *   Otherwise, `false`.
 */
const commentNeeded = computed(() => {
	return props.configModel.some((el) => {
		if (el) {
			return el.options.forceComment === true;
		}
	});
});

/**
 * Index of the latest saved version, which the table is compared with
 */
const latestIndex = computed(() => {
	return configurationVariablesArchive.value.length - 1;
});

/**
 * A computed property that determines if a user has permission to modify a configuration.
 *
 * The variable evaluates the user's administrative rights and role-based permissions in the context of the provided configuration model.
 * It checks the following conditions:
 * - If the user has administrative rights, they are granted modify access without further checks.
 * - If the user lacks administrative rights, the function iterates through the configuration model and associated roles for the bases.
 * - If the user has view permission but lacks modify permission for any configuration model base, modify access is denied.
 * - Otherwise, modify access is determined based on the presence of a specific role (`configuration.modify`).
 *
 * This property is useful for implementing fine-grained access control in applications where permissions are calculated dynamically based on roles and configuration details.
 */
const userCanModify = computed(() => {
	if (userSt.hasAdminRights) {
		return true;
	}

	const data: any = {};

	props.configModel.forEach((el) => {
		if (el && el.name !== '__NONE__') {
			data[el.base] = el.name;
		}
	});

	for (let base of baseSt.getBases) {
		if (configurationVariables.value) {
			const permissionPrefix = `configurationModel.${base.name}.${
				data[base.name]
			}`;

			if (
				userSt.getRoles.includes(`${permissionPrefix}.view`) &&
				!userSt.getRoles.includes(`${permissionPrefix}.modify`)
			) {
				return false;
			}
		}
	}

	return userSt.getRoles.includes('configuration.modify');
});

/**
 * A computed property that dynamically generates and returns a list of configuration variables,
 * incorporating modifications, constant variables, archived variables, and filtering logic based on the provided states or properties.
 *
 * The resulting array consists of configuration variables prioritizing current variables, constant variables,
 * and archived variables while applying filters, sorting, and error-checking logic where applicable.
 *
 * The computation includes:
 * - Combining the current configuration variables with additional constant variables and archived variables.
 * - Updating variable details (e.g., type, value, source) if certain conditions are met, such as `forced` state.
 * - Adding missing variables from constant variables or archive if the `addIfAbsent` condition is present.
 * - Marking archived variables that no longer exist in the current configuration as `deleted`.
 * - Checking for any errors in configuration and sorting the resulting list by variable names in a case-insensitive manner.
 * - Applying a user-provided filter to the variable name, type, or value.
 *
 * The computed array of configuration variables is designed to account for multiple data sources while ensuring consistency and flexibility.
 *
 * @return {Array<ConfigurationVariableToDisplay>} The processed and filtered list of configuration variables to display.
 */
const allRows = computed(() => {
	let array: Array<ConfigurationVariableToDisplay> = [];

	if (configurationVariables.value?.variables) {
		array = [...configurationVariables.value.variables];
	}

	// By name, the first when there are several
	const byName = firstByName(array);

	if (constVariables.value.length > 0) {
		constVariables.value.forEach((el) => {
			const current = byName.get(el.name);

			if (current) {
				if (el.forced) {
					current.constantVariable = true;
					current.forced = true;
					current.value = el.value;
					current.valueKey = el.valueKey ?? '';
					current.type = el.type;
					// Shows the password of the constant; its own is kept
					current.revealSource = el.source;
					current.sourceModel = el.sourceModel ?? '';
					current.sourceBase = el.sourceBase ?? '';
				}
			} else {
				if (el.addIfAbsent) {
					const added: ConfigurationVariableToDisplay = {
						name: el.name ?? '',
						type: el.type ?? ConfigurationVariableType.STRING,
						value: el.value,
						valueKey: el.valueKey ?? '',
						forced: el.forced ?? false,
						addIfAbsent: el.addIfAbsent ?? false,
						constantVariable: true,
						sourceBase: el.sourceBase ?? '',
						sourceModel: el.sourceModel ?? '',
						revealSource: el.source,
						valueState: el.valueState,
					};
					array.push(added);
					byName.set(added.name, added);
				}
			}
		});
	}

	if (configurationVariablesArchive.value[latestIndex.value]?.variables) {
		configurationVariablesArchive.value[latestIndex.value]?.variables.forEach(
			(archiveEl) => {
				if (!byName.has(archiveEl.name)) {
					const removed: ConfigurationVariableToDisplay = {
						name: archiveEl.name,
						type: archiveEl.type,
						value: archiveEl.value,
						valueKey: archiveEl.valueKey ?? '',
						source: archiveEl.source,
						deleted: true,
					};
					array.push(removed);
					byName.set(removed.name, removed);
				}
			},
		);
	}

	array = checkForErrors(array);

	array.sort((a, b) => {
		return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
	});

	return array;
});

/**
 * The variables of the latest saved version, by name
 */
const latestByName = computed(() =>
	firstByName(
		configurationVariablesArchive.value[latestIndex.value]?.variables ?? [],
	),
);

/**
 * The rows matching the filter
 */
const configurationWithCurrentArchive = computed(() => {
	let array = allRows.value;

	if (onlyInvalid.value) {
		array = array.filter((el) => !!el.error);
	}

	return filterVariableRows(array, props.filter);
});

/**
 * A computed property that generates a unique list of configuration variable names.
 * It collects variable names from two sources: `configurationVariables.value?.variables`
 * and `constVariables.value`. The names are added to a `Set` to ensure uniqueness.
 *
 * If `configurationVariables.value?.variables` exists, their `name` properties are
 * added to the `Set`. Additionally, for each element in `constVariables.value`,
 * the `name` is added to the `Set` if the `addIfAbsent` property of the element is `true`.
 *
 * The `Set` is then converted to an array and returned.
 *
 * @type {import('vue').ComputedRef<string[]>}
 */
const configurationVariableNames = computed(() => {
	const set = new Set();

	if (configurationVariables.value?.variables) {
		configurationVariables.value.variables.forEach((el) => {
			set.add(el.name);
		});
	}

	constVariables.value.forEach((el) => {
		if (el.addIfAbsent) {
			set.add(el.name);
		}
	});

	return Array.from(set);
});

/**
 * A computed property that determines whether a specific condition or state is different
 * based on the result of the `isDifferentThan` function. The value updates reactively
 * whenever the dependencies of the computed property change.
 *
 * @type {boolean}
 */
const isDifferent = computed(() => {
	return isDifferentThan();
});

// As the save panel shows its bar: the list then leaves room to scroll its
// end above it
const saveBarShown = computed(
	() =>
		userCanModify.value &&
		!loading.value &&
		(saving.value || isDifferent.value),
);

/**
 * A computed property that evaluates whether the current version differs from the shown version.
 *
 * The property depends on a reactive `version` value and determines if it is different
 * based on the result of the `isDifferentThan` function.
 *
 * @type {import('vue').ComputedRef<boolean>}
 */
const differentThanShownVersion = computed(() => {
	return isDifferentThan(version.value);
});

/**
 * Reactive computed property that determines if the import functionality is enabled.
 * The value is derived based on the existence and non-empty state of the `variables` in the
 * `configurationVariables` object.
 *
 * @type {boolean}
 */
const importEnabled = computed(() => {
	return (
		!!configurationVariables.value?.variables &&
		configurationVariables.value?.variables.length > 0
	);
});

/**
 * A computed property that generates a label string based on the promotion candidate preview configuration.
 *
 * The label is constructed by iterating over the bases provided by `baseSt.getBases` and appending base-specific
 * information from the `promotionCandidatePreviewConfig` object. If multiple base information exists, they are
 * separated by a forward slash. Additionally, the version from the configuration is appended to the label string.
 *
 * If the `promotionCandidatePreviewConfig` is not defined or does not exist, the computed property resolves to
 * an empty string.
 *
 * @type {import('vue').ComputedRef<string>}
 */
const previewLabel = computed(() => {
	if (promotionCandidatePreviewConfig.value) {
		let label = '';
		const config = promotionCandidatePreviewConfig.value as any;

		for (let base of baseSt.getBases) {
			if (config[base.name]) {
				if (label) {
					label += '/';
				}
				label += config[base.name];
			}
		}

		label += ` version. ${config.version}`;

		return label;
	}

	return '';
});

//====================================================
// Methods
//====================================================
/**
 * Variables by name, the first when there are several of one name. Looking
 * each up in a list instead takes seconds with thousands of variables.
 */
function firstByName<Variable extends { name: string }>(
	variables: readonly Variable[],
) {
	const byName = new Map<string, Variable>();
	for (const variable of variables) {
		if (!byName.has(variable.name)) {
			byName.set(variable.name, variable);
		}
	}
	return byName;
}

/**
 * Asynchronously fetches and processes configuration data for a given system setup.
 * This function retrieves data from multiple API endpoints, applies filtering, processes the retrieved
 * data, and updates corresponding variables in the current state of the application.
 *
 * The function handles configuration model rules, constant variables, and configuration history
 * and applies base-specific and metadata-based filtering criteria. Additionally, it manages potential
 * promotions if the user has modification permissions for the loaded configurations.
 *
 * Key operations:
 * - Initializes various configuration-related variables and sets up filtering parameters.
 * - Validates the presence of a `configModel` in the provided properties.
 * - Fetches configuration data, rules, count, and constant variables from the server using
 *   parallel API requests.
 * - Processes the retrieved data to update state variables such as `configurationVariables`,
 *   `configurationModelRules`, and `constVariables`.
 * - Notifies the user in case of data-fetching errors.
 *
 * The function also handles additional scenarios:
 * - Maintains a local archive of configuration records for history purposes.
 * - Adjusts the current configuration version based on received data.
 * - Handles specific criteria for constant variables and updates their properties based
 *   on associated metadata.
 * - Initiates promotion candidate fetching asynchronously if modification permissions are enabled.
 *
 * @function
 * @async
 *
 * @returns {Promise<void>} Resolves when the configuration data has been successfully processed and
 * state variables have been updated. Handles errors internally and does not return any result or throw errors.
 */
const getConfiguration = async () => {
	adding.value = false;
	loadError.value = false;
	historyOpen.value = false;
	deliveriesOpen.value = false;
	configurationVariables.value = null;
	constVariables.value = [];
	configurationModelRules.value = [];
	configurationVariablesArchive.value = [];
	localPromotionCandidates.value = [];
	version.value = -1;
	currentConfigurationFilter = {};

	const rowsLimit = 20;

	if (!props.configModel) {
		return;
	}

	const allEmpty = !props.configModel.some((el) => {
		return el;
	});

	if (allEmpty) {
		return;
	}

	loading.value = true;

	const rulesFilter: any = {
		where: { or: [], rules: { $ne: [] } },
	};

	const filter: any = {
		order: 'effectiveDate DESC',
		limit: rowsLimit,
		include: ['member'],
		where: {},
	};

	const constVariablesWhere: any = {};

	baseSt.getBases.forEach((el) => {
		filter.where[`__metadata.${el.name}`] = { $eq: null };
	});

	currentConfigurationFilter = filter;

	props.configModel.forEach((el) => {
		if (el && el.name !== '__NONE__') {
			filter.where[`__metadata.${el.base}`] = el.name;
			rulesFilter.where.or.push({ name: el.name });
			constVariablesWhere[`${el.base}`] = el.name;
		}
	});

	try {
		const request = towerAxios.get(
			`configurations?filter=${JSON.stringify(filter, null, '')}`,
		);

		const countFilter = cloneDeep(filter);
		countFilter.limit = undefined;
		countFilter.order = undefined;

		const countRequest = towerAxios.get(
			`configurations/count?filter=${JSON.stringify(countFilter, null, '')}`,
		);

		const constVariablesRequest = towerAxios.get(
			`constantVariables/findLatest?filter=${JSON.stringify(
				constVariablesWhere,
				null,
				'',
			)}`,
		);

		const configurationModelRequest = towerAxios.get(
			`configurationModels?filter=${JSON.stringify(rulesFilter, undefined, '')}`,
		);

		let response, constVariablesResponse, configurationModelResponse;

		const fullResponse = await Promise.all([
			request,
			constVariablesRequest,
			configurationModelRequest,
			countRequest,
		]);
		response = fullResponse[0];
		constVariablesResponse = fullResponse[1];
		configurationModelResponse = fullResponse[2];

		const count = fullResponse[3];

		if (response.status === 200) {
			configurationVariables.value = null;
			configurationVariablesArchive.value = [];
			if (response.data.length > 0) {
				// Deep copy
				configurationVariables.value = structuredClone(response.data[0]);
				if (count.data > rowsLimit) {
					configurationVariablesArchive.value = [
						...[...Array(count.data - rowsLimit).keys()].map(() => {
							return {} as Configuration;
						}),
						...response.data.reverse(),
					];
				} else {
					configurationVariablesArchive.value = [...response.data.reverse()];
				}

				if (configurationVariablesArchive.value.length > 0) {
					version.value = count.data - 1;
				}
			}

			// A configuration without versions yet can start from a candidate too
			if (userCanModify.value) {
				getPromotionCandidates()
					.then(() => {
						// Ignore async
					})
					.catch(() => {
						// Ignore errors
					});
			}
		}

		if (constVariablesResponse.status === 200) {
			constVariables.value = constVariablesResponse.data;
			constVariables.value.map((el) => {
				el.currentType = el.type;
				el.currentValue = el.value;
				el.from = '';
				baseSt.getBases.forEach((base) => {
					if ((el as any)[base.name]) {
						if (el.from) {
							el.from = (el as any)[base.name];
						} else {
							el.from += `/${(el as any)[base.name]}`;
						}
					}
				});
			});
		}

		if (
			configurationModelResponse.status === 200 &&
			configurationModelResponse.data.length > 0
		) {
			configurationModelResponse.data.forEach((el: ConfigurationModel) => {
				configurationModelRules.value = [
					...configurationModelRules.value,
					...el.rules,
				];
			});
		}
	} catch (e) {
		loadError.value = true;
	}

	loading.value = false;
	loaded.value = true;
};

/**
 * Adds a new variable to the configuration if it does not already exist.
 *
 * This function checks if the provided variable exists in the list of variables
 * stored in `configurationVariables`. If the variable does not exist, it is added
 * to the list. If `configurationVariables.value` is not initialized, it initializes
 * the configuration with default values before attempting to add the variable.
 *
 * @param {ConfigurationVariable} variable - The variable to be added to the configuration.
 */
const addNewVariable = (variable: ConfigurationVariable) => {
	if (!configurationVariables.value) {
		configurationVariables.value = {
			createdBy: undefined,
			description: '',
			draft: false,
			effectiveDate: new Date(),
			version: -1,
			id: '',
			promoted: false,
			variables: [],
		};
	}
	if (
		!configurationVariables.value?.variables.some((el) => {
			return el.name === variable.name;
		})
	) {
		configurationVariables.value?.variables.push(variable);
	}
};

/**
 * Removes a variable with the specified name from the configuration variables list.
 *
 * This function modifies the `configurationVariables` object by filtering out
 * the variable with the given name from its `variables` array, if it exists.
 *
 * @param {string} name - The name of the variable to be removed.
 */
const removeVariable = (name: string) => {
	if (configurationVariables.value) {
		configurationVariables.value.variables =
			configurationVariables.value.variables.filter((el) => {
				return el.name !== name;
			});
	}
};

/**
 * Validates an array of configuration variables against predefined rules and assigns error messages if validation fails.
 *
 * The function checks each configuration variable in the provided array against a set of rules. If a variable does not satisfy
 * the conditions specified in the rules, it assigns an error message to the variable and indicates that errors were found by
 * updating the `hasErrors.value` flag.
 *
 * Rules may include:
 * - Matching specific values or regular expressions for a target property of the variable.
 * - Validating conditions for specific properties based on matching rules.
 *
 * Variables with `constantVariable` and `forced` properties are exempt from validation.
 *
 * @param {Array<ConfigurationVariableToDisplay>} array - The array of configuration variables to validate.
 * @returns {Array<ConfigurationVariableToDisplay>} The array of configuration variables, which may include error messages for invalid entries.
 */
const checkForErrors = (array: Array<ConfigurationVariableToDisplay>) => {
	hasErrors.value = false;

	if (configurationModelRules.value.length > 0) {
		array.forEach((el) => {
			el.error = undefined;

			if (el.constantVariable && el.forced) {
				return;
			}

			// The value of a saved password is not here: the server checks it
			const savedPassword =
				el.type === ConfigurationVariableType.PASSWORD &&
				el.value === undefined;

			const anyEl: any = el;
			const messages: Array<string> = [];

			configurationModelRules.value.forEach((rule) => {
				const applies = rule.targetRegEx
					? new RegExp(rule.targetValue).test(anyEl[rule.targetType])
					: anyEl[rule.targetType] === rule.targetValue;

				if (!applies || (savedPassword && rule.conditionType === 'value')) {
					return;
				}

				const value = valueAsString(anyEl[rule.conditionType]);
				const valid = rule.conditionRegEx
					? new RegExp(rule.conditionValue).test(value)
					: value === rule.conditionValue;

				if (!valid) {
					// Say when a rule is about the type rather than the value
					const part = rule.conditionType === 'type' ? 'Type: ' : '';
					const message = `${part}${rule.error ?? 'Invalid value'}`;
					if (!messages.includes(message)) {
						messages.push(message);
					}
				}
			});

			if (messages.length > 0) {
				el.error = messages.join('\n');
				hasErrors.value = true;
			}
		});
	}

	return array;
};

/**
 * A function that resets the comment field and displays the comments dialog.
 *
 * Resets the value of the `comment` variable to an empty string
 * and sets the `commentsDialog` variable to `true` to trigger the display
 * of the dialog interface for comments.
 */
const showCommentsDialog = () => {
	comment.value = '';
	commentsDialog.value = true;
};

/**
 * Asynchronously saves the current configuration to the server.
 *
 * This function checks whether a configuration with a higher version already exists.
 * If a newer version exists, it aborts the save operation and fetches the latest configuration.
 * Otherwise, it attempts to save the provided configuration variables along with additional metadata.
 *
 * Notifications are displayed to the user to indicate the status of the operation, such as:
 * - Errors encountered during the save process.
 * - Successful completion of the operation.
 *
 * Dependencies:
 * - Axios for making HTTP requests.
 * - Quasar's notification system ($q.notify) for user feedback.
 *
 * The process includes:
 * - Verifying if the configuration version matches the latest version.
 * - Constructing a payload for the save operation based on defined variables and metadata.
 * - Sending the payload to the server via a POST request.
 * - Handling responses or errors from the server.
 *
 * The function updates UI indicators like loading states and fetches the configuration data
 * after a successful save or when an error necessitates version synchronization.
 *
 * Note: Handles async operations with proper use of `try-catch` blocks and async/await syntax.
 */
const saveConfiguration = async (basedOn?: unknown): Promise<boolean> => {
	// The version the draft is based on: the latest loaded, unless the user
	// chose to save over a newer one. The backend refuses a stale one with 409.
	const basedOnVersion =
		typeof basedOn === 'number'
			? basedOn
			: (configurationVariablesArchive.value[latestIndex.value]?.version ?? 0);

	if (configurationVariables.value?.variables) {
		saving.value = true;

		let response = null;
		try {
			const data: any = {
				// Passwords: a new value, or the saved one kept
				variables: configurationVariables.value?.variables.map(savedVariable),
				promoted: false,
				description: '',
				draft: false,
				comment: comment.value,
				basedOnVersion,
			};
			props.configModel.forEach((el) => {
				if (el && el.name !== '__NONE__') {
					data[el.base] = el.name;
				}
			});

			response = await towerAxios.post('/configurations', data);
		} catch (err) {
			if (err instanceof AxiosError && err.response?.status === 409) {
				saving.value = false;
				await showConflict(
					basedOnVersion,
					Number(err.response.data?.currentVersion),
				);
				return false;
			}

			let error = (err as any).message;

			if (err instanceof AxiosError) {
				error = err.response?.data?.message
					? err.response?.data?.message
					: err.message;
			}

			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: `Error saving configuration data: ${error}`,
			});
		}

		if (response && response.status === 201) {
			conflict.value = null;
			$q.notify({
				color: 'positive',
				position: 'top',
				message: 'Configuration saved successfully',
			});
			// Saved: what saving started stays visible until dismissed
			const items = response.data?.__delivery;
			delivery.value =
				Array.isArray(items) && items.length > 0
					? { version: response.data.version, items }
					: null;
			await getConfiguration();
		}

		saving.value = false;
		return response?.status === 201;
	}
	return false;
};

/**
 * Shows what the newer version changed, compared with the version the draft
 * is based on. The draft is kept.
 */
const showConflict = async (basedOn: number, current: number) => {
	const before =
		configurationVariablesArchive.value[latestIndex.value]?.variables ?? [];
	try {
		const filter = { ...currentConfigurationFilter, limit: 1 };
		const response = await towerAxios.get(
			`configurations?filter=${JSON.stringify(filter, null, '')}`,
		);
		const newer = response.data?.[0];
		conflict.value = {
			basedOn,
			current: newer?.version ?? current,
			changes: changesBetween(before, newer?.variables ?? []),
		};
	} catch {
		conflict.value = { basedOn, current, changes: [], unknown: true };
	}
};

// The user chose the newer version: the draft is dropped
const loadNewerVersion = async () => {
	conflict.value = null;
	await getConfiguration();
};

/**
 * The variables of the editor, unsaved edits included, as a file without
 * values of passwords (docs/import-export-4.0.md)
 */
const exportConfiguration = (models: Record<string, string>) => {
	if (!configurationVariables.value?.variables) {
		return;
	}

	return exportedFile(
		'configuration',
		models,
		configurationVariablesArchive.value[latestIndex.value]?.version,
		configurationVariables.value.variables,
	);
};

/**
 * The saved version an export with passwords is made from: the latest
 */
const savedVersionId = computed(
	() => configurationVariablesArchive.value[latestIndex.value]?._id ?? '',
);

/**
 * Reads a file for the editor: what it changes, and how to apply it once the
 * user has seen that (undefined when it cannot be imported). Nothing is
 * saved until the user saves.
 *
 * @param {Import} importDetails - The file read
 */
const importConfiguration = (importDetails: Import) => {
	let imported: ReturnType<typeof importedVariables>;
	try {
		imported = importedVariables(
			importDetails.fileData ?? '',
			'configuration',
			configurationVariables.value?.variables ?? [],
			configurationVariablesArchive.value[latestIndex.value]?.variables ?? [],
		);
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: `Not imported: ${e instanceof ImportError ? e.message : 'the file cannot be read'}`,
		});
		return;
	}

	return {
		summary: imported.summary,
		apply: () => {
			if (!configurationVariables.value) {
				configurationVariables.value = {
					createdBy: undefined,
					description: '',
					draft: false,
					effectiveDate: new Date(),
					version: -1,
					id: '',
					promoted: false,
					variables: [],
				};
			}
			configurationVariables.value.variables =
				imported.variables as Array<ConfigurationVariable>;
			grouping.redetect();

			$q.notify({
				color: 'positive',
				position: 'top',
				message: 'Variables imported: review them and save',
			});
		},
	};
};

/**
 * Determines whether the current state of configuration variables differs from a given archived state or from the latest archive.
 *
 * The function evaluates discrepancies between the `configurationVariables` and `configurationVariablesArchive` values based on several conditions:
 * - If no archived or current configuration variables exist, returns `false`.
 * - If there are no archived variables, but the current configuration variables are present, returns `true`.
 * - Compares a specific version of the archive (determined by the `versionToCheck` parameter or defaults to the latest archive version) with the current variables to identify differences, such as:
 *   - Variation in the number of variables.
 *   - Differences in variable properties, including `type`, `valueKey`, `value`, or specific transformations for `AWS` or `LIST` variable types.
 *   - Excludes constant variables that are marked as forced.
 *
 * @param {number} [versionToCheck] - An optional version index of the archived configuration variables to compare against. Defaults to the last version in the archive if not provided.
 * @returns {boolean} - Returns `true` if differences are detected, otherwise `false`.
 */
const isDifferentThan = (versionToCheck?: number) => {
	if (
		configurationVariablesArchive.value.length === 0 &&
		configurationVariables.value?.variables.length === 0
	) {
		return false;
	}

	if (
		configurationVariablesArchive.value.length === 0 &&
		configurationVariables.value?.variables.length !== 0 &&
		!!configurationVariables.value
	) {
		return true;
	}

	versionToCheck = !isNil(versionToCheck)
		? versionToCheck
		: configurationVariablesArchive.value.length - 1;

	if (configurationVariablesArchive.value.length > 0) {
		const currentVariables =
			configurationVariablesArchive.value[versionToCheck];

		if (
			currentVariables?.variables?.length !==
			configurationVariables.value?.variables.length
		) {
			return true;
		}

		const localByName = firstByName(
			configurationVariables.value?.variables ?? [],
		);
		const isDiff = currentVariables?.variables.some((el) => {
			const local = localByName.get(el.name);

			if (!local) {
				return true;
			} else {
				const asConstVariable = local as ConfigurationVariableToDisplay;
				if (asConstVariable.constantVariable && asConstVariable.forced) {
					return false;
				}

				if (
					local.type === ConfigurationVariableType.PASSWORD &&
					el.type === ConfigurationVariableType.PASSWORD &&
					el.value === undefined
				) {
					// Values of passwords are not here: only whether the saved one
					// of that version is kept
					return !keepsSaved(local, el);
				} else if (local.type === ConfigurationVariableType.AWS) {
					return (
						local.type !== el.type ||
						local.valueKey !== el.valueKey ||
						local.value !== el.value
					);
				} else if (local.type === ConfigurationVariableType.LIST) {
					const localArray = valueConverter(
						local.value,
						ConfigurationVariableType.STRING,
					);
					const elArray = valueConverter(
						el.value,
						ConfigurationVariableType.STRING,
					);
					return local.type !== el.type || elArray !== localArray;
				} else {
					if (local.type !== el.type) {
						return true;
					}

					const localValue = valueConverter(local.value, local.type);
					const elValue = valueConverter(el.value, el.type);

					return localValue !== elValue;
				}
			}
		});

		if (isDiff) {
			return true;
		}
	}

	return false;
};

/**
 * Restores the `configurationVariables` to the state stored in the archive for a specific version.
 * This method clones the variables associated with the specified version in the archive and assigns them
 * to the current `configurationVariables`. No operation is performed if the `configurationVariables` or
 * the archive for the desired version is undefined.
 *
 * The restoration is deep to avoid mutating the archived data or introducing unintended shared references.
 */
const fullRevert = () => {
	if (configurationVariables.value) {
		const variables = cloneDeep(
			configurationVariablesArchive.value[version.value]?.variables,
		);
		if (variables) {
			configurationVariables.value.variables = variables;
			grouping.redetect();
		}
	}
};

/**
 * Asynchronously promotes a configuration version if certain conditions are met.
 *
 * This function checks if specific configuration variables and their archive are present and properly defined.
 * It updates the configuration version's promotion status and notifies the user of the operation's success or failure.
 * If an error occurs during the promotion process, the promotion status is rolled back and an error notification is displayed.
 *
 * The promotion request is sent to the server using a `POST` request to the specified endpoint for the targeted configuration version.
 * Notifications are shown to indicate whether the promotion succeeded or failed.
 */
const promoteConfiguration = async () => {
	if (
		configurationVariables.value &&
		configurationVariablesArchive.value &&
		configurationVariablesArchive.value[version.value]
	) {
		const archiveConfig = configurationVariablesArchive.value[version.value];
		if (archiveConfig && 'promoted' in archiveConfig) {
			archiveConfig.promoted = true;
		}

		try {
			await towerAxios.post(
				`/configurations/${
					configurationVariablesArchive.value[version.value]?._id
				}/promote`,
			);
		} catch (e) {
			const archiveConfig = configurationVariablesArchive.value[version.value];
			if (archiveConfig && 'promoted' in archiveConfig) {
				archiveConfig.promoted = false;
			}

			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: 'Error promoting configuration',
			});

			return;
		}

		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'Configuration has been promoted successfully',
		});
	}
};

/**
 * Handles the promotion process by selecting a candidate's configuration
 * and updating configuration variables accordingly.
 *
 * This function evaluates the available promotion candidates and their categories.
 * It identifies the currently active promotion candidate based on its ID
 * and retrieves its associated configuration. Once identified, it updates
 * the `configurationVariables` collection by replacing existing variables
 * with those from the active promotion candidate's configuration.
 *
 * Preconditions:
 * - `localPromotionCandidates.value` and `promotionCandidatesCategories.value`
 *   must contain valid data structures for processing.
 * - The candidate's configuration is expected to contain a "variables" property
 *   holding details like name, type, and value.
 *
 * Notes:
 * - If the candidate's configuration variable type is a list, the function
 *   makes a deep copy of the variable's value.
 * - The function safely ensures that no operations proceed unless required
 *   values and structures are present and valid.
 */
const promote = () => {
	if (localPromotionCandidates.value && promotionCandidatesCategories.value) {
		let promoteFrom: Configuration | null = null;

		for (const array of promotionCandidatesCategories.value.values()) {
			for (const el of array as Array<{
				id: string;
				configuration: Configuration;
			}>) {
				if (el.id === activePromotionCandidate.value) {
					promoteFrom = el.configuration;
					break;
				}
			}
			if (promoteFrom) {
				break;
			}
		}

		// A configuration without versions yet starts empty, as when adding a variable
		if (promoteFrom && !configurationVariables.value) {
			configurationVariables.value = {
				createdBy: undefined,
				description: '',
				draft: false,
				effectiveDate: new Date(),
				version: -1,
				id: '',
				promoted: false,
				variables: [],
			};
		}

		if (promoteFrom && configurationVariables.value) {
			configurationVariables.value.variables = [];
			grouping.redetect();
			promoteFrom.variables.forEach((variable) => {
				configurationVariables.value?.variables.push({
					name: variable.name,
					type: variable.type,
					value:
						variable.type !== ConfigurationVariableType.LIST
							? variable.value
							: [...(variable.value as Array<string>)],
					valueKey: variable.valueKey,
					// A password is copied from where it is saved
					source: variable.source,
					valueState: variable.valueState,
				});
			});
		}
	}
};

/**
 * Fetches and processes the list of promotion candidates by constructing a model
 * based on provided configurations and sending it to an API endpoint.
 *
 * This function integrates information from `baseSt.getBases` and `props.configModel`
 * to dynamically build a request payload. The payload is then sent via a POST
 * request to the `/configurations/promotionCandidates` endpoint. On successful
 * response (status 200), the returned data is stored in `localPromotionCandidates.value`.
 *
 * @async
 * @function getPromotionCandidates
 * @returns {Promise<void>} A Promise that resolves once the promotion candidates
 * list is fetched and processed.
 */
const getPromotionCandidates = async () => {
	const model: any = {};

	baseSt.getBases.forEach((el) => {
		model[el.name] = { $eq: null };
	});

	props.configModel.forEach((el) => {
		if (el && el.name !== '__NONE__') {
			model[el.base] = el.name;
		}
	});

	const response = await towerAxios.post(
		'/configurations/promotionCandidates',
		model,
	);

	if (response.status === 200) {
		localPromotionCandidates.value = response.data;
	}
};

/**
 * Asynchronous function to display the promotion candidates dialog.
 *
 * This function sets the state of the promotionCandidatesDialog to true,
 * which indicates that the dialog should be displayed to the user.
 *
 * The function does not take any parameters and does not return
 * any value. It is executed asynchronously.
 */
const showPromotionCandidatesDialog = async () => {
	promotionCandidatesDialog.value = true;
};

/**
 * Toggles the active promotion candidate based on the provided ID.
 *
 * If the given `id` matches the current active promotion candidate's value,
 * it resets the value to an empty string, effectively deactivating it.
 * Otherwise, it sets the active promotion candidate's value to the given `id`.
 *
 * @param {string} id - The identifier of the promotion candidate to activate or deactivate.
 */
const setActivePromotionCandidate = (id: string) => {
	if (activePromotionCandidate.value === id) {
		activePromotionCandidate.value = '';
	} else {
		activePromotionCandidate.value = id;
	}
};

/**
 * Displays the promotion candidate preview dialog with the specified configuration.
 *
 * @function showPromotionCandidatePreviewDialog
 * @param {MouseEvent} event - The mouse event triggering the function.
 * The event's propagation will be stopped.
 * @param {Configuration} config - The configuration object for the promotion candidate preview dialog.
 */
const showPromotionCandidatePreviewDialog = (
	event: MouseEvent,
	config: Configuration,
) => {
	event.stopPropagation();

	promotionCandidatesPreviewDialog.value = true;
	promotionCandidatePreviewConfig.value = config;
};

/**
 * Updates the application's configuration variables for a specific version if they are not already loaded.
 *
 * The `versionChanged` function is triggered when the current version is updated. It performs the following tasks:
 * - Retrieves and updates configuration variables for the specified version if they are not already loaded.
 * - Constructs and sends a request to fetch configuration data based on specified filters.
 * - Updates the application state with the fetched configuration data.
 * - Notifies the user in case of an error during the request.
 *
 * @param {number} current - The current version index to be checked and potentially updated.
 */
const versionChanged = async (current: number) => {
	if (
		configurationVariablesArchive.value[current] &&
		!configurationVariablesArchive.value[current].variables
	) {
		historyLoading.value = true;
		historyError.value = false;

		const rulesFilter: any = {
			where: { or: [], rules: { $ne: [] } },
		};

		const filter: any = {
			include: ['member'],
			where: {
				version: current + 1,
			},
		};

		baseSt.getBases.forEach((el) => {
			filter.where[el.name] = { $eq: null };
		});

		props.configModel.forEach((el) => {
			if (el && el.name !== '__NONE__') {
				filter.where[el.base] = el.name;
				rulesFilter.where.or.push({ name: el.name });
			}
		});

		try {
			const request = await towerAxios.get(
				`configurations?filter=${JSON.stringify(filter, null, '')}`,
			);

			if (request.status === 200) {
				configurationVariablesArchive.value[current] = request.data[0];
			}
		} catch (e) {
			historyError.value = true;
		}

		historyLoading.value = false;
	}
};

//====================================================
// Watch
//====================================================
watch(
	() => props.configModel,
	() => {
		// It was about another configuration
		delivery.value = null;
		conflict.value = null;
		return getConfiguration();
	},
	{
		immediate: false,
		deep: true,
	},
);

watch(
	isDifferent,
	(current: boolean) => {
		if (current && !loading.value) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
	{ immediate: true },
);

watch(localPromotionCandidates, (current) => {
	emit('update:promotionCandidates', current);
});

watch(version, async (current) => {
	await versionChanged(current);
});

//====================================================
// Expose
//====================================================
/**
 * The configuration has no variables and no history yet
 */
const isEmpty = computed(() => {
	return (
		!loading.value &&
		configurationVariablesArchive.value.length === 0 &&
		(configurationVariables.value?.variables.length ?? 0) === 0
	);
});

/**
 * Opens the form adding a variable; the focus moves to it when it appears
 */
const startAdding = () => {
	adding.value = true;
};

// The form appears once it may be shown (the user's rights known, the
// configuration loaded), maybe after the button was pressed: focused then
watch(newVariablePanel, (panel) => {
	if (panel && adding.value) {
		panel.focus();
	}
});

const historyPanel = ref<{ $el: HTMLElement } | null>(null);
const deliveriesPanel = ref<{ $el: HTMLElement } | null>(null);

/**
 * In a narrow frame History and Deliveries open above the variables, out of
 * view when the page was scrolled: they are brought into it. Beside the
 * variables they are in view already, and nothing moves.
 */
const reveal = async (panel: Ref<{ $el: HTMLElement } | null>) => {
	await nextTick();
	const el = panel.value?.$el;
	if (!(el instanceof HTMLElement)) {
		return;
	}
	const { top, bottom } = el.getBoundingClientRect();
	if (top < 0 || bottom > window.innerHeight) {
		el.scrollIntoView({ block: 'start' });
	}
};

/**
 * Opens or closes the history, showing the latest version first
 */
const toggleHistory = () => {
	historyOpen.value = !historyOpen.value;
	if (historyOpen.value) {
		deliveriesOpen.value = false;
		version.value = latestIndex.value;
		void reveal(historyPanel);
	}
};

/**
 * Opens or closes the deliveries of the configuration
 */
const toggleDeliveries = () => {
	deliveriesOpen.value = !deliveriesOpen.value;
	if (deliveriesOpen.value) {
		historyOpen.value = false;
		void reveal(deliveriesPanel);
	}
};

// Values of every base of the configuration, null for those it has none
const deliveryBases = computed(() => {
	const bases: Record<string, string | null> = {};
	for (const base of baseSt.getBases) {
		bases[base.name] =
			props.configModel.find((el) => el.base === base.name)?.name ?? null;
	}
	return bases;
});

/**
 * There is at least one saved version to show in the history
 */
const hasHistory = computed(() => {
	return configurationVariablesArchive.value.length > 0;
});

/**
 * Number, date and author of the latest saved version
 */
const versionSummary = computed(() => {
	const latest = configurationVariablesArchive.value[latestIndex.value];
	if (!latest) {
		return null;
	}

	const by = latest.createdBy;
	return {
		version: latestIndex.value + 1,
		date: latest.effectiveDate
			? new Date(latest.effectiveDate).toLocaleString()
			: '',
		author: (by ? (by.type === 'ldap' ? by.display : by.username) : '') ?? '',
	};
});

/**
 * Number of variables shown and in all, without those being removed
 */
const variableCount = computed(() => {
	return {
		shown: configurationWithCurrentArchive.value.filter((el) => !el.deleted)
			.length,
		total: allRows.value.filter((el) => !el.deleted).length,
	};
});

/**
 * How many variables differ from the latest saved version
 */
const changeCount = computed(() => {
	const now = configurationVariables.value?.variables ?? [];
	const saved =
		configurationVariablesArchive.value[latestIndex.value]?.variables ?? [];
	const key = (el: ConfigurationVariable) =>
		JSON.stringify([el.type, el.value, el.valueKey ?? null]);
	const savedByName = new Map(saved.map((el) => [el.name, key(el)]));
	const nowNames = new Set(now.map((el) => el.name));

	let count = saved.filter((el) => !nowNames.has(el.name)).length;
	now.forEach((el) => {
		if (savedByName.get(el.name) !== key(el)) {
			count++;
		}
	});

	return count;
});

//====================================================
// Validation summary
//====================================================
const onlyInvalid = ref(false);
const errorPosition = ref(0);
// The error last moved to with the summary
const visitedError = ref('');

/**
 * Variables that break a rule, in table order
 */
const invalidRows = computed(() => {
	return allRows.value.filter((el) => !!el.error);
});

// Passwords whose saved value cannot be decrypted and was not replaced
const unreadablePasswords = computed(
	() => configurationVariables.value?.variables.filter(needsNewValue) ?? [],
);

const markPasswordUnreadable = (
	kind: 'configuration' | 'constant',
	name: string,
) => {
	if (kind === 'constant') {
		const variable = constVariables.value.find(
			(candidate) => candidate.name === name,
		);
		if (variable) variable.valueState = 'unreadable';
	} else {
		const variable = configurationVariables.value?.variables.find(
			(candidate) => candidate.name === name,
		);
		if (variable) variable.valueState = 'unreadable';
	}
};

const errorCountText = computed(() => {
	const count = invalidRows.value.length;
	return `${count} validation ${count === 1 ? 'error' : 'errors'}`;
});

// Why saving is not possible now
const blockedText = computed(() => {
	if (invalidRows.value.length > 0) {
		return errorCountText.value;
	}
	return passwordsBlockedText(configurationVariables.value?.variables ?? []);
});

// Once every error is fixed, the table shows everything again
watch(
	() => invalidRows.value.length,
	(count) => {
		if (count === 0) {
			onlyInvalid.value = false;
		}
		if (errorPosition.value >= count) {
			errorPosition.value = Math.max(0, count - 1);
		}
	},
);

/**
 * Scrolls to an invalid variable, highlights it and focuses its value
 */
const goToError = async (position: number) => {
	const count = invalidRows.value.length;
	if (count === 0) {
		return;
	}

	errorPosition.value = (position + count) % count;
	const name = invalidRows.value[errorPosition.value]?.name;
	if (!name) {
		return;
	}

	visitedError.value = name;
	await locateVariable(name);
	if (grouping.view.value === 'tree') {
		await showInTree(name, true);
		return;
	}
	setTimeout(() => {
		document
			.querySelector<HTMLElement>(
				`[data-variable="${CSS.escape(name)}"] .tower-row__value input, [data-variable="${CSS.escape(name)}"] .tower-row__value textarea`,
			)
			?.focus({ preventScroll: true });
	}, 350);
};

//====================================================
// Tree of variables
//====================================================
/**
 * The rows by an identity that is unique also if a name is there twice. The
 * tree knows variables by it and by their names, and nothing else of them.
 */
const rowsById = computed(() => {
	const byId = new Map<string, ConfigurationVariableToDisplay>();
	const idOf = new Map<ConfigurationVariableToDisplay, string>();
	for (const row of allRows.value) {
		let id = row.name;
		for (let copy = 2; byId.has(id); copy++) {
			id = `${row.name}\u0000${copy}`;
		}
		byId.set(id, row);
		idOf.set(row, id);
	}
	return { byId, idOf };
});

interface NamedRow {
	readonly id: string;
	readonly name: string;
}

// The same list while the names stay: editing a value regroups nothing
const namesOf = (
	rows: ConfigurationVariableToDisplay[],
	previous: readonly NamedRow[] | undefined,
): readonly NamedRow[] => {
	const next = rows.map((row) => ({
		id: rowsById.value.idOf.get(row) ?? row.name,
		name: row.name,
	}));
	return previous?.length === next.length &&
		next.every((el, i) => el.id === previous[i]?.id)
		? previous
		: next;
};
const allNames = computed<readonly NamedRow[]>((previous) =>
	namesOf(allRows.value, previous),
);
const matchingNames = computed<readonly NamedRow[]>((previous) =>
	namesOf(configurationWithCurrentArchive.value, previous),
);

const groupingTarget = computed(() => ({
	kind: 'configuration' as const,
	path: props.configModel.map((el) => ({ base: el.base, value: el.name })),
}));

const plainNames = computed(() => allNames.value.map((el) => el.name));
const grouping = useVariableGrouping({
	target: () => groupingTarget.value,
	names: () => plainNames.value,
	loading: () => loading.value,
});

const tree = useVariableTree({
	variables: () => allNames.value,
	matching: () => matchingNames.value,
	filter: () =>
		props.filter || onlyInvalid.value
			? `${onlyInvalid.value}:${props.filter ?? ''}`
			: '',
	separator: () => grouping.separator.value,
	scope: () => pathValuesKey(groupingTarget.value.path),
	loading: () => loading.value,
});

const treegrid: Ref<InstanceType<typeof VariableTreegrid> | null> = ref(null);

// None for a moment, when the variable is gone and its row not yet
const treeRow = (id: string) => {
	const row = rowsById.value.byId.get(id);
	return row ? [row] : [];
};

// These replace the button that was pressed, or its whole row
const removeFromTree = (id: string, name: string) => {
	void treegrid.value?.keepFocus(id);
	removeVariable(name);
};
const addFromTree = (id: string, variable: ConfigurationVariable) => {
	void treegrid.value?.keepFocus(id);
	addNewVariable(variable);
};

/**
 * Shows the variables as a table or as a tree, of the same edited variables
 */
const setView = async (view: GroupingView) => {
	// What is being typed in a field is finished first, not cut
	await treegrid.value?.settle();
	await grouping.setView(view);
};

/**
 * Shows a variable in the tree, in its expanded groups. It is there once the
 * variables are loaded and drawn.
 */
const showInTree = async (name: string, edit = false) => {
	const idOf = () => allNames.value.find((el) => el.name === name)?.id;
	for (
		let frame = 0;
		frame < 60 && (loading.value || !treegrid.value || idOf() === undefined);
		frame++
	) {
		await new Promise((resolve) => requestAnimationFrame(resolve));
	}
	const id = idOf();
	if (id === undefined || !tree.expandTo(id)) {
		return false;
	}
	await nextTick();
	return (
		(await (edit ? treegrid.value?.edit(id) : treegrid.value?.reveal(id))) ??
		false
	);
};

/**
 * The values chosen, as text
 */
const contextLabel = computed(() => {
	return props.configModel
		.filter((el) => el && el.name !== '__NONE__')
		.map((el) => el.name)
		.join(' › ');
});

// A variable picked in the history, highlighted for a moment
const highlighted = ref('');
let highlightTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Scrolls the table to a variable and highlights it
 */
const locateVariable = async (name: string) => {
	if (!configurationWithCurrentArchive.value.some((el) => el.name === name)) {
		emit('clearFilter');
		await nextTick();
	}
	await grouping.whenReady;
	await nextTick();

	let found = false;
	if (grouping.view.value === 'tree') {
		found = await showInTree(name);
	} else {
		// The rows are drawn once the table is in view, a few frames after the
		// variables load
		let row: Element | null = null;
		for (let frame = 0; frame < 60 && !row; frame++) {
			row = document.querySelector(`[data-variable="${CSS.escape(name)}"]`);
			if (!row) {
				await new Promise((resolve) => requestAnimationFrame(resolve));
			}
		}
		row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
		found = !!row;
	}

	highlighted.value = name;
	clearTimeout(highlightTimer);
	highlightTimer = setTimeout(() => {
		highlighted.value = '';
	}, 2500);
	return found;
};

// Saving from the unsaved-changes dialog: not with errors, nor when a comment
// must be written first
const canSaveNow = computed(
	() =>
		isDifferent.value &&
		!loading.value &&
		!saving.value &&
		invalidRows.value.length === 0 &&
		unreadablePasswords.value.length === 0 &&
		!commentNeeded.value,
);

defineExpose({
	loaded,
	locateVariable,
	save: () => saveConfiguration(),
	canSaveNow,
	startAdding,
	variableCount,
	loadError,
	versionSummary,
	toggleHistory,
	historyOpen,
	hasHistory,
	toggleDeliveries,
	deliveriesOpen,
	importConfiguration,
	exportConfiguration,
	savedVersionId,
	importEnabled,
	userCanModify,
	showPromotionCandidatesDialog,
	groupingView: grouping.view,
	setGroupingView: setView,
	customSeparator: grouping.customSeparator,
	detectedSeparator: grouping.detectedSeparator,
	saveSeparator: grouping.saveSeparator,
	resetSeparator: grouping.resetSeparator,
});
</script>

<style scoped></style>
