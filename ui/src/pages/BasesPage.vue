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
	<div class="tw:flex tw:flex-col tw:h-full tw:max-h-full">
		<q-dialog v-model="deleteDialog">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Delete {{ model?.name }}</div>
				</q-card-section>

				<q-card-section>
					Are you sure you want to delete <b>{{ model?.name }}</b> from
					{{ route.params.base }}?
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Delete"
						@click="deleteModel"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<q-dialog v-model="deleteRuleDialog">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Remove rule</div>
				</q-card-section>

				<q-card-section>
					Are you sure you want to remove this rule?
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Remove"
						@click="deleteRule"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<q-dialog v-model="deleteRestrictionDialog">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Remove combination</div>
				</q-card-section>

				<q-card-section>
					Are you sure you want to remove this allowed combination?
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Remove"
						@click="deleteRestriction"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<q-dialog v-model="discardDialog">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Unsaved changes</div>
				</q-card-section>

				<q-card-section>
					<b>{{ model?.name }}</b> has changes that are not saved. Do you want
					to discard them?
				</q-card-section>

				<q-card-actions align="right">
					<q-btn
						v-close-popup
						color="secondary"
						flat
						label="Keep editing"
						@click="pendingAction = null"
					/>
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Discard changes"
						@click="discardChanges"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<q-dialog v-model="createDialog" @hide="newName = ''">
			<q-card class="tw:w-100 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">New {{ route.params.base }} value</div>
				</q-card-section>

				<q-card-section>
					<q-input
						v-model="newName"
						:error="!!newNameError"
						:error-message="newNameError"
						autofocus
						dense
						label="Name"
						@keyup.enter="createModel"
					/>
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						:disable="!newName.trim() || !!newNameError"
						:loading="creating"
						flat
						label="Create"
						@click="createModel"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<h1 class="tw:mb-5">{{ route.params.base }}</h1>

		<div
			class="tw:flex tw:flex-col tw:md:flex-row tw:flex-1 tw:min-h-0 tw:gap-6"
		>
			<!-- Values of the base -->
			<aside
				:aria-label="`Values of ${route.params.base}`"
				class="tw:flex tw:flex-col tw:gap-3 tw:md:w-48 tw:xl:w-60 tw:flex-none tw:md:min-h-0"
			>
				<q-btn
					v-if="canCreate"
					class="tower-btn-secondary"
					flat
					icon="sym_o_add"
					label="New value"
					@click="askToLeave(openCreateDialog)"
				/>
				<q-input
					v-model="valueSearch"
					:aria-label="`Search values of ${route.params.base}`"
					clearable
					clear-icon="sym_o_close"
					dense
					placeholder="Search values"
				>
					<template #prepend>
						<q-icon name="sym_o_search" />
					</template>
				</q-input>
				<q-list
					class="tower-value-list tw:overflow-auto tw:max-h-60 tw:md:max-h-none tw:md:flex-1"
				>
					<q-item
						v-for="value of filteredModels"
						:key="value._id ?? value.name"
						:aria-current="model?._id === value._id"
						:class="{
							'tower-value-list__item--active': model?._id === value._id,
						}"
						clickable
						@click="askToLeave(() => selectModel(value._id))"
					>
						<q-item-section avatar class="tw:min-w-0 tw:pr-2">
							<q-icon :name="currentIcon" size="1.125rem" />
						</q-item-section>
						<q-item-section class="fullWordWrap">{{
							value.name
						}}</q-item-section>
					</q-item>
					<div
						v-if="
							!loading && baseModels.length > 0 && filteredModels.length === 0
						"
						class="tw:px-2 tw:py-3 tw:text-xs tw:text-muted"
					>
						No values match "{{ valueSearch }}"
					</div>
				</q-list>
			</aside>

			<!-- The chosen value -->
			<section
				class="tw:flex tw:flex-col tw:flex-1 tw:min-w-0 tw:min-h-0"
				:aria-label="model ? model.name : undefined"
			>
				<div
					v-if="!model && !loading"
					class="tw:flex tw:flex-1 tw:flex-col tw:items-center tw:justify-center tw:text-center tw:gap-1 tw:py-12"
				>
					<template v-if="baseModels.length === 0">
						<div class="tw:text-sm tw:font-medium">
							{{ route.params.base }} has no values yet
						</div>
						<div class="tw:text-xs tw:text-muted tw:max-w-sm">
							Configurations are made for a combination of values, such as an
							environment called dev or prod.
						</div>
						<q-btn
							v-if="canCreate"
							class="tw:bg-action tw:mt-3"
							flat
							icon="sym_o_add"
							label="New value"
							@click="openCreateDialog"
						/>
					</template>
					<template v-else>
						<div class="tw:text-sm tw:font-medium">Choose a value</div>
						<div class="tw:text-xs tw:text-muted">
							Its rules and settings will be shown here
						</div>
					</template>
				</div>

				<template v-if="model">
					<div class="tw:flex tw:items-start tw:gap-3">
						<div class="tw:flex-1 tw:min-w-0">
							<div class="tw:text-xs tw:text-muted">
								{{ route.params.base }}
							</div>
							<h2 class="tower-value-title fullWordWrap">{{ model.name }}</h2>
						</div>
						<q-btn
							v-if="userCanModify && model._id"
							:aria-label="`Actions for ${model.name}`"
							flat
							icon="sym_o_more_horiz"
							padding="xs"
						>
							<q-menu anchor="bottom right" self="top right">
								<q-list dense class="tw:min-w-40">
									<q-item v-close-popup clickable @click="deleteDialog = true">
										<q-item-section avatar class="tw:min-w-0 tw:pr-2">
											<q-icon color="negative" name="sym_o_delete" />
										</q-item-section>
										<q-item-section class="tw:text-negative">
											Delete value
										</q-item-section>
									</q-item>
								</q-list>
							</q-menu>
						</q-btn>
					</div>

					<q-tabs
						v-model="tab"
						align="left"
						class="tw:mt-4 tower-tabs"
						:breakpoint="0"
						dense
						indicator-color="secondary"
					>
						<q-tab :label="`Rules (${model.rules.length})`" name="rules" />
						<q-tab
							v-if="model.base !== baseSt.getBases[0]?.name"
							:label="`Restrictions (${model.restrictions.length})`"
							name="restrictions"
						/>
						<q-tab label="Other settings" name="other" />
						<q-tab
							v-if="model.base === baseSt.getBases[0]?.name"
							label="Configuration template"
							name="template"
						/>
					</q-tabs>

					<validation-summary
						v-if="userCanModify"
						:problems="problems"
						:scope="tabContent"
						class="tw:mt-3 tw:mb-0"
						@reveal="revealProblems"
					/>
					<div
						ref="tabContent"
						class="tw:flex-1 tw:min-h-0 tw:overflow-auto tw:pt-4"
					>
						<!-- Rules -->
						<template v-if="tab === 'rules'">
							<p class="tw:text-xs tw:text-muted tw:max-w-2xl tw:mb-3">
								Rules are checked when a configuration using
								<b>{{ model.name }}</b> is saved; a configuration that breaks
								one is not saved and shows its message.
							</p>
							<div
								v-if="model.rules.length > 0 || userCanModify"
								class="tw:flex tw:items-center tw:gap-3 tw:mb-1"
							>
								<q-input
									v-if="model.rules.length > 0"
									v-model="filter"
									aria-label="Filter rules"
									class="tw:w-72"
									clearable
									clear-icon="sym_o_close"
									dense
									placeholder="Filter rules"
								>
									<template #prepend>
										<q-icon name="sym_o_search" />
									</template>
								</q-input>
								<q-space />
								<q-btn
									v-if="userCanModify"
									class="tower-btn-secondary"
									flat
									icon="sym_o_add"
									label="Add rule"
									@click="addRule"
								/>
							</div>
							<rule-row
								v-for="(rule, index) of filteredRules"
								:id="rule._id"
								:key="rule._id"
								ref="ruleRows"
								v-model:condition-reg-ex="rule.conditionRegEx"
								v-model:condition-type="rule.conditionType"
								v-model:condition-value="rule.conditionValue"
								v-model:error="rule.error"
								v-model:target-reg-ex="rule.targetRegEx"
								v-model:target-type="rule.targetType"
								v-model:target-value="rule.targetValue"
								:position="index + 1"
								:read-only="!userCanModify"
								:reveal-errors="revealErrors"
								@deleteClicked="showDeleteDialog"
							/>
							<div
								v-if="model.rules.length === 0"
								class="tw:py-10 tw:text-center"
							>
								<div class="tw:text-sm tw:font-medium">No rules yet</div>
								<div class="tw:text-xs tw:text-muted">
									For example: variables whose name is app.port must have a
									value that matches ^\d+$
								</div>
							</div>
							<div
								v-else-if="filteredRules.length === 0"
								class="tw:py-6 tw:text-xs tw:text-muted"
							>
								No rules match "{{ filter }}"
							</div>
						</template>

						<!-- Restrictions -->
						<template v-if="tab === 'restrictions'">
							<p class="tw:text-xs tw:text-muted tw:max-w-2xl tw:mb-2">
								When restrictions are on, a configuration can use
								<b>{{ model.name }}</b> only together with one of the
								combinations below. "Any" matches every value.
							</p>
							<q-toggle
								v-model="model.options.hasRestrictions"
								:disable="!userCanModify"
								label="Restrictions are on"
							/>
							<div
								v-if="model.options.hasRestrictions"
								class="tw:flex tw:items-center tw:gap-3 tw:mt-2 tw:mb-1"
							>
								<q-input
									v-if="model.restrictions.length > 0"
									v-model="filter"
									aria-label="Filter combinations"
									class="tw:w-72"
									clearable
									clear-icon="sym_o_close"
									dense
									placeholder="Filter combinations"
								>
									<template #prepend>
										<q-icon name="sym_o_search" />
									</template>
								</q-input>
								<q-space />
								<q-btn
									v-if="userCanModify"
									class="tower-btn-secondary"
									flat
									icon="sym_o_add"
									label="Add combination"
									@click="addRestriction"
								/>
							</div>
							<restriction-row
								v-for="restrict of filteredRestrictions"
								:key="restrict.__id"
								v-model="
									model.restrictions[model.restrictions.indexOf(restrict)]
								"
								:base-models="previousBaseModels"
								:position="model.restrictions.indexOf(restrict) + 1"
								:read-only="!model.options.hasRestrictions || !userCanModify"
								@deleteRestriction="showDeleteRestrictionDialog"
							/>
							<div
								v-if="
									model.options.hasRestrictions &&
									model.restrictions.length === 0
								"
								class="tw:py-10 tw:text-center"
							>
								<div class="tw:text-sm tw:font-medium">
									No allowed combinations yet
								</div>
								<div class="tw:text-xs tw:text-muted">
									Add at least one, or configurations with
									{{ model.name }} cannot be saved
								</div>
							</div>
						</template>

						<!-- Other settings -->
						<template v-if="tab === 'other'">
							<q-toggle
								v-model="modelForceComment"
								:disable="!userCanModify"
								label="Require a comment"
							/>
							<p class="tw:text-xs tw:text-muted tw:max-w-2xl tw:mt-1">
								Saving a configuration that uses
								<b>{{ model.name }}</b> asks for a comment describing the
								change.
							</p>
						</template>

						<!-- Configuration template -->
						<template v-if="tab === 'template'">
							<q-toggle
								v-model="modelTemplateEnabled"
								:disable="!userCanModify"
								label="Use a template"
							/>
							<p class="tw:text-xs tw:text-muted tw:max-w-2xl tw:mt-1 tw:mb-3">
								Choose which bases configurations of
								<b>{{ model.name }}</b> are made of.
								{{ baseSt.getBases[0]?.name }} is always included.
							</p>
							<div class="tw:flex tw:flex-col">
								<template v-for="(base, i) of baseSt.getBases" :key="base.name">
									<q-toggle
										v-model="templateValues[i]"
										:disable="!modelTemplateEnabled || i == 0 || !userCanModify"
										:label="base.name"
									/>
								</template>
							</div>
						</template>
					</div>

					<save-panel
						v-if="userCanModify"
						:error-text="errorText"
						:has-errors="hasErrors"
						:loading="loading"
						:save-enabled="isDifferent"
						@saveClicked="saveModel"
					/>
				</template>
			</section>
		</div>
	</div>
</template>

<script lang="ts" setup>
import ValidationSummary from 'components/basic/validationSummary.vue';
// This component manages the creation, modification, and deletion of Configuration Models.
// It allows users to select a base type (e.g. 'device', 'interface'), then choose an existing
// model or create a new one. Users can define rules, restrictions, and other settings for the model.

import { useRoute } from 'vue-router';
import { computed, nextTick, onMounted, Ref, ref, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import {
	ConfigurationModel,
	ConfigurationModelRule,
	ConfigurationModelRuleConditionType,
	ConfigurationModelRuleTargetType,
} from 'components/configurationModel/configurationModel';
import SavePanel from 'components/basic/savePanel.vue';
import RuleRow from 'components/configurationModel/ruleRow.vue';
import { v4 as uuidv4 } from 'uuid';
import { useQuasar } from 'quasar';
import { userStore } from 'stores/user';
import RestrictionRow from 'components/configurationModel/restrictionRow.vue';
import { navigationStore } from 'stores/navigation';
import { cloneDeep, isEqual, isNil } from 'lodash';

//====================================================
// Const
//====================================================
const route = useRoute(); // Access to the current route information.
const baseSt = basesStore(); // Pinia store for base configurations.
const userSt = userStore(); // Pinia store for user information and permissions.
const $q = useQuasar(); // Quasar framework utilities (notifications, dialogs, etc.).
const navigationSt = navigationStore(); // Pinia store for navigation guards.

//====================================================
// Data
//====================================================
/**
 * The currently selected or new configuration model being edited.
 * Null if no model is selected or being created.
 */
const model: Ref<ConfigurationModel | null> = ref(null);
/**
 * A reactive copy of the rules from the loaded `model`. Used to detect changes.
 */
const rules: Ref<Array<ConfigurationModelRule>> = ref([]);
/**
 * A reactive copy of the restrictions from the loaded `model`. Used to detect changes.
 */
const restrictions: Ref<Array<any>> = ref([]); // TODO: Define a proper type for restrictions if possible
/**
 * A reactive copy of the `model.options.hasRestrictions` flag. Used to detect changes.
 */
const modelHasRestrictions = ref(false);
/**
 * A reactive copy of the `model.options.forceComment` flag. Used to detect changes.
 */
const modelForceComment = ref(false);
/**
 * A reactive copy of the `model.options.templateEnabled` flag. Used to detect changes.
 */
const modelTemplateEnabled = ref(false);
/**
 * A reactive copy of the `model.template` values. Used to detect changes.
 */
const templateValues: Ref<Array<boolean>> = ref([]);
/**
 * List of all configuration models available for the current base type (route.params.base).
 */
const baseModels: Ref<Array<ConfigurationModel>> = ref([]);
/**
 * List of model names from previous/parent base types, used for restriction selection.
 * Each inner array corresponds to a previous base type and contains its model names.
 */
const previousBaseModels: Ref<Array<Array<string>>> = ref([]);

/**
 * Loading state indicator, true when data is being fetched or saved.
 */
const loading = ref(false);

/**
 * Text filtering the rules or allowed combinations
 */
const filter = ref('');

const valueSearch = ref('');

const ruleRows: Ref<Array<typeof RuleRow>> = ref([]);

const createDialog = ref(false);
const newName = ref('');
const creating = ref(false);

const discardDialog = ref(false);
const pendingAction: Ref<(() => void) | null> = ref(null);

/**
 * The currently active tab (e.g. 'rules', 'restrictions', 'other', 'template').
 */
const tab = ref('rules');

/**
 * Controls the visibility of the rule deletion confirmation dialog.
 */
const deleteRuleDialog = ref(false);
/**
 * Stores the ID of the rule marked for deletion.
 */
const toDeleteRuleId = ref('');

/**
 * Controls the visibility of the restriction deletion confirmation dialog.
 */
const deleteRestrictionDialog = ref(false);
/**
 * Stores the ID of the restriction marked for deletion.
 */
const toDeleteRestrictionId = ref('');

/**
 * Controls the visibility of the model deletion confirmation dialog.
 */
const deleteDialog = ref(false);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	// Fetch initial data when the component is mounted.
	await getBaseModels();
	// Initialize the templateValues array based on the number of bases.
	// By default, all template values are true.
	for (let i = 0; i < baseSt.getBases.length; i++) {
		templateValues.value[i] = true;
	}
});

//====================================================
// Computed
//====================================================
/**
 * Computes the icon name for the current base type selected in the route.
 * @returns {string | undefined} The icon name or undefined if not found.
 */
const currentIcon = computed(() => {
	const found = baseSt.getBases.find((el) => {
		return el.name === route.params.base;
	});

	if (found) {
		return found.icon;
	}

	return undefined;
});

/**
 * Checks if the current model data (including rules, restrictions, and options)
 * has been modified compared to its original state (when it was loaded or created).
 * @returns {boolean} True if there are unsaved changes, false otherwise.
 */
const isDifferent = computed(() => {
	if (!model.value) {
		return false; // No model selected/loaded, so no changes.
	}

	if (!model.value._id) {
		return true; // New model (no _id yet), so it's different by definition.
	}

	// Check for differences in the number of rules.
	if (rules.value.length !== model.value?.rules.length) {
		return true;
	}

	// Check for differences in the number of restrictions.
	if (restrictions.value.length !== model.value?.restrictions.length) {
		return true;
	}

	// Check for changes in the 'hasRestrictions' option.
	if (modelHasRestrictions.value !== model.value?.options.hasRestrictions) {
		return true;
	}

	// Check for changes in the 'forceComment' option.
	if (isNil(model.value?.options.forceComment) && modelForceComment.value) {
		return true;
	} else if (
		!isNil(model.value?.options.forceComment) &&
		modelForceComment.value !== model.value?.options.forceComment
	) {
		return true;
	}

	// Check for changes in the 'templateEnabled' option.
	if (
		isNil(model.value?.options.templateEnabled) &&
		modelTemplateEnabled.value
	) {
		return true;
	} else if (
		!isNil(model.value?.options.templateEnabled) &&
		modelTemplateEnabled.value !== model.value?.options.templateEnabled
	) {
		return true;
	}

	// Check for changes in template values if the template is enabled.
	if (
		!isEqual(model.value.template, templateValues.value) &&
		modelTemplateEnabled.value
	) {
		return true;
	}

	// Check if any rule has been modified.
	const diffRules = model.value.rules.some((el) => {
		return !rules.value.some((rule) => {
			// Compare all properties of a rule.
			return (
				rule._id === el._id &&
				rule.targetRegEx === el.targetRegEx &&
				rule.targetType === el.targetType &&
				rule.targetValue === el.targetValue &&
				rule.conditionRegEx === el.conditionRegEx &&
				rule.conditionType === el.conditionType &&
				rule.conditionValue === el.conditionValue &&
				rule.error === el.error
			);
		});
	});

	if (diffRules) {
		return true;
	}

	// Check if any restriction has been modified.
	return model.value?.restrictions.some((el) => {
		const found = restrictions.value.find((restriction) => {
			return restriction.__id === el.__id;
		});

		if (found) {
			// Compare all properties of a restriction.
			const restrictionKeys = Object.keys(el);
			const foundKeys = Object.keys(found);

			if (restrictionKeys.length !== foundKeys.length) {
				return true; // Different number of keys implies change.
			}

			for (const key of restrictionKeys) {
				if (el[key] !== found[key]) {
					return true; // Different value for a key implies change.
				}
			}
			return false; // No differences found for this restriction.
		}
		return true; // Restriction exists in an original model but not in the local copy (or vice-versa, handled by length check).
	});
});

/**
 * Checks for errors in the model configuration.
 * Currently, it only checks if restrictions are enabled, but no restrictions are defined.
 * @returns {boolean} True if there are errors, false otherwise.
 */
/**
 * What is missing before the value can be saved, with the tab it is on
 */
const problemList = computed(() => {
	const list: Array<{ message: string; tab: string }> = [];
	if (!model.value) {
		return list;
	}

	model.value.rules.forEach((rule, index) => {
		if (!rule.targetValue || !rule.conditionValue || !rule.error) {
			list.push({
				message: `Rule ${index + 1} needs all of its fields filled in.`,
				tab: 'rules',
			});
		}
	});

	if (model.value.options.hasRestrictions) {
		model.value.restrictions.forEach((restriction, index) => {
			const empty = !Object.keys(restriction).some((key) => {
				return key !== '__id' && !!restriction[key];
			});
			if (empty) {
				list.push({
					message: `Combination ${index + 1} needs at least one value chosen.`,
					tab: 'restrictions',
				});
			}
		});
	}

	return list;
});

const problems = computed(() => problemList.value.map((el) => el.message));

const hasErrors = computed(() => problems.value.length > 0);

// The reason shown in the save bar
const errorText = computed(() => {
	return problems.value.length === 1
		? (problems.value[0] ?? '')
		: `${problems.value.length} problems to fix`;
});

// Where the invalid fields are, for the summary
const tabContent: Ref<HTMLElement | null> = ref(null);
// Empty fields of rules show as errors before they are touched
const revealErrors = ref(false);

/**
 * Shows every error, on the tab of the first problem if this tab has none
 */
const revealProblems = () => {
	revealErrors.value = true;
	filter.value = '';
	if (!problemList.value.some((el) => el.tab === tab.value)) {
		tab.value = problemList.value[0]?.tab ?? tab.value;
	}
};

// A different value starts without revealed errors
watch(
	() => model.value?._id,
	() => {
		revealErrors.value = false;
	},
);

/**
 * Determines if the current user has permission to modify the configuration model.
 * Checks for 'admin' role or specific 'configurationModel.modify' roles.
 * @returns {boolean} True if the user can modify, false otherwise.
 */
const userCanModify = computed(() => {
	if (userSt.getRoles.includes('admin')) {
		return true;
	}

	if (model.value) {
		// Construct a permission prefix based on the model's base and name.
		const prefix = `configurationModel.${model.value.base}.${model.value.name}`;

		// Check for general modify permission and specific model permissions.
		if (userSt.getRoles.includes('configurationModel.modify')) {
			if (
				userSt.getRoles.includes(`${prefix}.modify`) || // Has specific modify permission
				!userSt.getRoles.includes(`${prefix}.view`) // Or doesn't even have a view (implies modify if general modify is present)
			) {
				return true;
			}
		}
		// Fallback for users who might have a general modify role but not specific ones.
		// This part seems redundant if the above `if` block correctly handles it.
		// However, it ensures that if a user has 'configurationModel.modify', they can modify.
		// This might be intended as a broader permission.
		return (
			userSt.getRoles.includes('configurationModel.modify') ||
			userSt.getRoles.includes('admin') // Double check for an admin role
		);
	}
	// If no model is selected, default to false (or could be based on a general "create" permission if applicable).
	return false;
});

/**
 * Users with the right to modify configuration models can create values
 */
const canCreate = computed(() => {
	return (
		userSt.getRoles.includes('admin') ||
		userSt.getRoles.includes('configurationModel.modify')
	);
});

/**
 * Values of the base matching the search field
 */
const filteredModels = computed(() => {
	const search = (valueSearch.value ?? '').toLowerCase();
	return baseModels.value.filter((el) => {
		return el.name.toLowerCase().includes(search);
	});
});

/**
 * Rules of the chosen value matching the filter field
 */
const filteredRules = computed(() => {
	if (!model.value) {
		return [];
	}

	const search = (filter.value ?? '').toLowerCase();
	return model.value.rules.filter((rule) => {
		return [rule.targetValue, rule.conditionValue, rule.error].some((text) =>
			(text ?? '').toLowerCase().includes(search),
		);
	});
});

/**
 * Allowed combinations of the chosen value matching the filter field
 */
const filteredRestrictions = computed(() => {
	if (!model.value) {
		return [];
	}

	const search = (filter.value ?? '').toLowerCase();
	if (!search) {
		return model.value.restrictions;
	}

	return model.value.restrictions.filter((restriction) => {
		return Object.keys(restriction).some((key) => {
			return (
				key !== '__id' &&
				String(restriction[key] ?? '')
					.toLowerCase()
					.includes(search)
			);
		});
	});
});

/**
 * Error of the name typed in the "New value" dialog
 */
const newNameError = computed(() => {
	const name = newName.value.trim();
	if (name && baseModels.value.some((el) => el.name === name)) {
		return `${route.params.base} already has a value called ${name}`;
	}

	return '';
});

//====================================================
// Methods
//====================================================
/**
 * Fetches all configuration models for the current base type (from `route.params.base`).
 * Populates `baseModels` and then calls `getPreviousBaseModels`.
 */
const getBaseModels = async () => {
	loading.value = true;

	const filter = {
		order: 'name ASC',
		where: {
			base: route.params.base,
		},
	};
	try {
		const response = await towerAxios.get(
			`/configurationModels?filter=${JSON.stringify(filter, undefined, '')}`,
		);

		if (response.status === 200) {
			baseModels.value = response.data;
		}
	} catch (error) {
		console.error('Failed to get base models:', error);
		$q.notify({
			color: 'negative',
			position: 'top',
			message: `Failed to load models for base ${route.params.base}`,
		});
		baseModels.value = []; // Clear or set to empty on error
	}

	await getPreviousBaseModels();

	loading.value = false;
};

/**
 * Fetches model names from all base types that hierarchically precede the current base type.
 * This data is used for populating selection options in restrictions.
 * Populates `previousBaseModels`.
 */
const getPreviousBaseModels = async () => {
	previousBaseModels.value = [];
	for (let base of baseSt.getBases) {
		if (base.name == route.params.base) {
			break; // Stop once the current base is reached in the hierarchy.
		}

		const filter = {
			order: 'name ASC',
			where: {
				base: base.name,
			},
		};
		try {
			const response = await towerAxios.get(
				`/configurationModels?filter=${JSON.stringify(filter, undefined, '')}`,
			);

			if (response.status === 200) {
				const modelNames: Array<string> = [];
				response.data.forEach((el: ConfigurationModel) => {
					modelNames.push(el.name);
				});
				previousBaseModels.value.push(modelNames);
			}
		} catch (error) {
			console.error(
				`Failed to get previous base models for ${base.name}:`,
				error,
			);
			// Optionally notify user or handle error, e.g., push an empty array
			previousBaseModels.value.push([]);
		}
	}
};

/**
 * Runs `action` at once, or after the user agrees to discard unsaved changes
 */
const askToLeave = (action: () => void) => {
	if (isDifferent.value) {
		pendingAction.value = action;
		discardDialog.value = true;
	} else {
		action();
	}
};

/**
 * Throws away unsaved changes, then runs the action waiting for it
 */
const discardChanges = async () => {
	const action = pendingAction.value;
	pendingAction.value = null;
	const id = model.value?._id;

	// Edits are made on the loaded objects, so they are loaded again
	model.value = null;
	await getBaseModels();
	navigationSt.allowNavigation();

	if (action) {
		action();
	} else if (id) {
		selectModel(id);
	}
};

/**
 * Shows the value with the given id
 */
const selectModel = (id: string | undefined) => {
	const found = baseModels.value.find((el) => el._id === id);
	if (found && found !== model.value) {
		filter.value = '';
		model.value = found;
	}
};

/**
 * Opens the dialog creating a new value
 */
const openCreateDialog = () => {
	newName.value = '';
	createDialog.value = true;
};

/**
 * Creates and saves a value with the name from the dialog, then shows it
 */
const createModel = async () => {
	const name = newName.value.trim();
	if (!name || newNameError.value || creating.value) {
		return;
	}

	creating.value = true;
	try {
		const toSave: ConfigurationModel = {
			name,
			base: route.params.base as string,
			rules: [],
			restrictions: [],
			options: {
				hasRestrictions: false,
				forceComment: false,
				templateEnabled: false,
			},
			template: [],
		};

		const response = await towerAxios.put('/configurationModels', toSave);

		if (response.status === 200) {
			createDialog.value = false;
			await getBaseModels();
			selectModel(response.data._id);
			tab.value = 'rules';

			$q.notify({
				color: 'positive',
				position: 'top',
				message: `${name} created`,
			});
		}
	} catch (e) {
		console.error('Error creating model:', e);
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: `Error creating ${name}`,
		});
	}
	creating.value = false;
};

/**
 * Adds an empty rule at the end and moves the focus to it
 */
const addRule = () => {
	if (!model.value) {
		return;
	}

	filter.value = '';
	model.value.rules.push({
		_id: uuidv4(),
		targetValue: '',
		targetType: ConfigurationModelRuleTargetType.NAME,
		targetRegEx: false,
		conditionValue: '',
		conditionType: ConfigurationModelRuleConditionType.VALUE,
		conditionRegEx: false,
		error: '',
	});

	nextTick(() => {
		ruleRows.value[ruleRows.value.length - 1]?.focus();
	});
};

/**
 * Adds an empty allowed combination at the end
 */
const addRestriction = () => {
	if (!model.value) {
		return;
	}

	filter.value = '';
	model.value.restrictions.push({ __id: uuidv4() });
};

/**
 * Shows the rule deletion confirmation dialog.
 * @param {string} id - The ID of the rule to be deleted.
 */
const showDeleteDialog = (id: string) => {
	toDeleteRuleId.value = id;
	deleteRuleDialog.value = true;
};

/**
 * Deletes the rule with ID `toDeleteRuleId` from the `model.rules` array.
 */
const deleteRule = () => {
	if (model.value && model.value.rules) {
		model.value.rules = model.value.rules.filter((el) => {
			return el._id !== toDeleteRuleId.value;
		});
	}
	toDeleteRuleId.value = ''; // Clear the ID after deletion
};

/**
 * Shows the restriction deletion confirmation dialog.
 * @param {string} id - The ID (`__id`) of the restriction to be deleted.
 */
const showDeleteRestrictionDialog = (id: string) => {
	toDeleteRestrictionId.value = id;
	deleteRestrictionDialog.value = true;
};

/**
 * Deletes the restriction with ID `toDeleteRestrictionId` from the `model.restrictions` array.
 */
const deleteRestriction = () => {
	if (model.value?.restrictions) {
		model.value.restrictions = model.value.restrictions.filter((el) => {
			return el.__id !== toDeleteRestrictionId.value;
		});
	}
	toDeleteRestrictionId.value = ''; // Clear the ID after deletion
};

/**
 * Saves the current configuration model to the backend.
 * Handles both creating new models and updating existing ones.
 * Shows notifications for success or failure.
 */
const saveModel = async () => {
	if (model.value) {
		loading.value = true;

		// Ensure options are set, defaulting to false if nil.
		model.value.options.forceComment = isNil(modelForceComment.value)
			? false
			: modelForceComment.value;

		model.value.options.templateEnabled = isNil(modelTemplateEnabled.value)
			? false
			: modelTemplateEnabled.value;

		// Only include template values if template is enabled.
		if (model.value.options.templateEnabled) {
			model.value.template = templateValues.value;
		} else {
			// Consider clearing model.value.template if not enabled, or ensure backend handles it.
			// model.value.template = []; // Or undefined, depending on API expectation
		}

		// Prepare the payload for saving.
		const toSave: ConfigurationModel = {
			rules: model.value?.rules ?? [],
			name: model.value.name,
			base: model.value?.base,
			options: model.value?.options,
			restrictions: model.value?.restrictions,
			template: model.value?.template ?? [],
			_id: model.value?._id, // Will be undefined for new models.
		};

		try {
			const response = await towerAxios.put('/configurationModels', toSave);

			if (response.status === 200) {
				// After a successful save, refresh the list of base models.
				await getBaseModels();
				// Update local reactive data with the response from the server (which might include new _id, etc.).
				updateCurrentData(response.data);
				// Ensure the model's _id is updated if it was a new model.
				if (model.value) {
					// model.value should still be defined here
					model.value._id = response.data._id;
				}

				$q.notify({
					color: 'positive',
					position: 'top',
					message: `${model.value?.name} ${model.value?.base} saved successfully`,
				});

				// Update the main model ref with the saved data to ensure consistency
				// and to reflect any server-side changes (like timestamps, if any).
				model.value = response.data;
				navigationSt.allowNavigation(); // Allow navigation as changes are saved.
			}
		} catch (e) {
			console.error('Error saving model:', e);
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: `Error saving ${model?.value?.name} ${model?.value?.base}`,
			});
		}

		loading.value = false;
	}
};

/**
 * Updates local reactive copies (`rules`, `restrictions`, options flags, `templateValues`)
 * based on the provided `current` ConfigurationModel. This is used when a model is loaded
 * or after it's saved to synchronize the editing state with the canonical model data.
 * @param {ConfigurationModel} current - The configuration model to use as the source.
 */
const updateCurrentData = (current: ConfigurationModel) => {
	// Deep clone rules and restrictions to avoid direct mutation of the source model's arrays
	// and to correctly track differences for the `isDifferent` computed property.
	rules.value = cloneDeep(current.rules || []);
	restrictions.value = cloneDeep(current.restrictions || []);

	modelHasRestrictions.value = current.options.hasRestrictions;
	modelForceComment.value = isNil(current.options.forceComment)
		? false
		: current.options.forceComment;

	modelTemplateEnabled.value = isNil(current.options.templateEnabled)
		? false
		: current.options.templateEnabled;

	// Initialize templateValues: if current.template is nil or empty, default all to true.
	// Otherwise, use a deep clone of current.template.
	if (isNil(current.template) || current.template.length === 0) {
		templateValues.value = Array(baseSt.getBases.length).fill(true);
	} else {
		templateValues.value = cloneDeep(current.template);
	}
};

/**
 * Deletes the currently selected configuration model from the backend.
 * Clears the `model.value` and refreshes the list of base models.
 * Shows notifications for success or failure.
 */
const deleteModel = async () => {
	try {
		if (model.value && model.value._id) {
			const idToDelete = model.value._id;
			const modelName = model.value.name;
			const modelBase = model.value.base;

			model.value = null; // Clear the current model selection.

			await towerAxios.delete(`/configurationModels/${idToDelete}`);

			await getBaseModels(); // Refresh the list of models.

			$q.notify({
				color: 'positive',
				position: 'top',
				message: `Model ${modelName} (${modelBase}) removed successfully`,
			});
			navigationSt.allowNavigation(); // Allow navigation as the model is deleted.
		}
	} catch (e) {
		console.error('Error deleting model:', e);
		// If deletion fails, the model might still be selected or in an inconsistent state.
		// Consider re-fetching or restoring model.value if necessary, or guiding the user.
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error deleting model',
		});
	}
};

//====================================================
// Watch
//====================================================
/**
 * Watches for changes in the route path.
 * If the path changes (e.g. navigating to a different base type),
 * it resets the current model and active tab, then reloads base models for the new route.
 */
watch(
	() => route.path,
	async () => {
		model.value = null; // Clear the selected model.
		valueSearch.value = '';
		filter.value = '';
		tab.value = 'rules'; // Reset to the default tab.
		await getBaseModels(); // Fetch models for the new base type.
	},
);

/**
 * Watches for changes in the `model.value` (i.e., when a new model is selected or created).
 * If `model.value` changes to a non-null value, it calls `updateCurrentData`
 * to synchronize the local editing state (rules, restrictions, options) with the new model.
 * @param {ConfigurationModel | null} current - The new value of `model.value`.
 */
watch(
	() => model.value,
	(current) => {
		if (current) {
			// When a new model is selected or created, update the local reactive copies.
			updateCurrentData(current);
		} else {
			// If model is cleared, reset local copies as well.
			rules.value = [];
			restrictions.value = [];
			modelHasRestrictions.value = false;
			modelForceComment.value = false;
			modelTemplateEnabled.value = false;
			templateValues.value = Array(baseSt.getBases.length).fill(true);
		}
	},
);

/**
 * Watches the `isDifferent` computed property.
 * If `isDifferent` becomes true (meaning there are unsaved changes) and not loading,
 * it calls `navigationSt.preventNavigation()` to warn the user before navigating away.
 * If `isDifferent` becomes false (no unsaved changes), it allows navigation.
 * @param {boolean} current - The new value of `isDifferent`.
 */
watch(isDifferent, (current: boolean) => {
	if (current && !loading.value) {
		navigationSt.preventNavigation(); // Prevent navigation if there are unsaved changes.
	} else {
		navigationSt.allowNavigation(); // Allow navigation if no unsaved changes or if loading.
	}
});
</script>

<style></style>
