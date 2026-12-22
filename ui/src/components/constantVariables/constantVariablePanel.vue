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
	<div
		class="tower-variables-frame tw:flex-1 tw:min-h-0 tw:min-w-0 tw:max-h-full"
	>
		<div
			class="tower-variables-layout tw:flex tw:flex-1 tw:min-h-0 tw:max-h-full"
		>
			<q-card
				class="tower-data-card__body tower-variables tower-variables--constants tw:bg-workspace tw:text-ink tw:flex tw:items-start tw:flex-col tw:justify-between tw:grow tw:overflow-hidden tw:max-h-full"
				flat
			>
				<q-inner-loading :showing="loading">
					<q-spinner-clock color="secondary" size="3em" />
					<div class="tw:mt-3">Please wait, loading...</div>
				</q-inner-loading>
				<conflict-notice
					v-if="conflict"
					:conflict="conflict"
					:saving="loading"
					class="tw:w-full tw:flex-none"
					@keep-mine="saveConstantVariables(conflict.current)"
					@load-theirs="loadNewerVersion"
				/>
				<variable-actions :actions="actions" />
				<new-variable-dialog
					v-model="creation.open.value"
					:group="creation.group.value"
					:naming="naming"
					:taken-names="constVariableNames"
					subject="these constants"
					title="Add constant variable"
					@add="creation.add"
					@hide="creation.onClosed"
				>
					<div class="tower-new-variable__switches">
						<q-toggle v-model="newForced" dense label="Forced">
							<q-tooltip :delay="300" class="tw:max-w-xs"
								>Replaces the value and type of this variable in every
								configuration below this level that defines it</q-tooltip
							>
						</q-toggle>
						<q-toggle v-model="newAddIfAbsent" dense label="Add if missing">
							<q-tooltip :delay="300" class="tw:max-w-xs"
								>Adds this variable to every configuration below this level that
								does not define it</q-tooltip
							>
						</q-toggle>
					</div>
				</new-variable-dialog>
				<empty-state
					v-if="loadError && !loading"
					error
					icon="sym_o_error"
					text="Nothing was changed. Check your connection and try again."
					title="The constant variables could not be loaded"
				>
					<q-btn
						class="tower-btn-secondary"
						flat
						icon="sym_o_refresh"
						label="Try again"
						@click="getConstantVariables"
					/>
				</empty-state>
				<empty-state
					v-else-if="isEmpty && !loading"
					:text="
						userCanModify
							? 'Constant variables set here are added to, or override, every configuration below this level.'
							: 'Nothing is set at this level, and you cannot add variables here.'
					"
					title="No constant variables yet"
				>
					<q-btn
						v-if="userCanModify"
						class="tw:bg-action"
						flat
						icon="sym_o_add"
						label="Add first variable"
						@click="startAdding()"
					/>
				</empty-state>
				<div
					v-if="
						constVariablesWithCurrentArchive.length > 0 &&
						!loading &&
						!loadError &&
						grouping.ready.value &&
						grouping.view.value === 'table'
					"
					class="tower-table-header tower-variable-grid tw:w-full tw:items-center tw:px-2 tw:gap-3 tw:flex-none"
				>
					<div>Name</div>
					<div class="tw:flex tw:gap-2 tw:items-center tw:min-w-0">
						<div class="tower-row__type tw:flex-none tw:pl-2.5">Type</div>
						<div class="tw:pl-2.5 tw:flex-1">Value</div>
						<div class="tower-row__flag">
							Forced
							<info-tip
								label="Forced"
								text="Replaces the value and type of this variable in every configuration below this level that defines it. Those configurations cannot change it."
							/>
						</div>
						<div class="tower-row__flag">
							Add if missing
							<info-tip
								label="Add if missing"
								text="Adds this variable to every configuration below this level that does not define it. Configurations that define it keep their own value unless Forced is on."
							/>
						</div>
						<div class="tower-row__actions">
							<span class="sr-only">Actions</span>
						</div>
					</div>
				</div>
				<div
					v-if="
						!loading &&
						!loadError &&
						grouping.ready.value &&
						constVariables?.variables
					"
					class="tw:w-full tw:flex tw:grow tw:max-h-full tw:overflow-auto"
				>
					<empty-state
						v-if="
							(!constVariablesWithCurrentArchive ||
								constVariablesWithCurrentArchive.length === 0) &&
							!loading &&
							!filter &&
							constVariablesArchive.length > 0
						"
						text="Every constant variable was removed in the latest version. Earlier versions are in the history."
						title="No constant variables in the latest version"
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
						v-if="
							grouping.view.value === 'tree' &&
							constVariablesWithCurrentArchive.length > 0
						"
						ref="treegrid"
						:columns="6"
						:counts="tree.counts.value"
						:expanded="tree.expanded.value"
						:highlighted="highlighted"
						:nodes="tree.nodes.value"
						:separator="grouping.separator.value"
						:stacked="{ below: 50, height: 140 }"
						class="tw:min-w-0"
						label="Constant variables"
						@toggle="(id, open) => tree.setExpanded([id], open)"
					>
						<template #header>
							<div
								class="tower-table-header tower-variable-grid tw:w-full tw:items-center tw:px-2 tw:gap-3"
							>
								<treegrid-name-header
									:has-groups="tree.hasGroups.value"
									@collapse-all="tree.collapseAll"
									@expand-all="tree.expandAll"
								/>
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
									<div class="tower-row__flag" role="columnheader">
										Forced
										<info-tip
											label="Forced"
											text="Replaces the value and type of this variable in every configuration below this level that defines it. Those configurations cannot change it."
										/>
									</div>
									<div class="tower-row__flag" role="columnheader">
										Add if missing
										<info-tip
											label="Add if missing"
											text="Adds this variable to every configuration below this level that does not define it. Configurations that define it keep their own value unless Forced is on."
										/>
									</div>
									<div class="tower-row__actions" role="columnheader">
										<span class="sr-only">Actions</span>
									</div>
								</div>
							</div>
						</template>
						<template #variable="{ node }">
							<constant-variable-row
								v-for="constVar of treeRow(node.id)"
								:key="constVar.name"
								v-model:add-if-absent="constVar.addIfAbsent"
								v-model:forced="constVar.forced"
								v-model:type="constVar.type"
								v-model:value="constVar.value"
								v-model:value-key="constVar.valueKey"
								:current-archive="latestByName.get(constVar.name)"
								:current-version="latestByName.get(constVar.name)"
								:deleted="constVar.deleted"
								:disable="!userCanModify"
								:grid="2"
								:is-new="constVar.isNew"
								:name="constVar.name"
								:row-id="idOf(constVar)"
								:source="constVar.source"
								:value-state="constVar.valueState"
								cells
								@addVariable="recreate(constVar, $event)"
								@removeVariable="remove(constVar)"
							>
								<template #name>
									<treegrid-name
										:node="node"
										:separator="grouping.separator.value"
									/>
								</template>
							</constant-variable-row>
						</template>
					</variable-treegrid>
					<div v-else class="tw:flex-1 tw:overflow-auto tw:max-h-full">
						<q-intersection
							v-for="constVar of constVariablesWithCurrentArchive"
							:key="constVar.name"
							:class="{ 'tower-row-highlight': highlighted === constVar.name }"
							:data-variable="constVar.name"
							once
							class="tower-configuration-row"
							transition="fade"
						>
							<constant-variable-row
								v-model:add-if-absent="constVar.addIfAbsent"
								v-model:forced="constVar.forced"
								v-model:type="constVar.type"
								v-model:value="constVar.value"
								v-model:value-key="constVar.valueKey"
								:current-archive="latestByName.get(constVar.name)"
								:current-version="latestByName.get(constVar.name)"
								:deleted="constVar.deleted"
								:disable="!userCanModify"
								:grid="2"
								:is-new="constVar.isNew"
								:name="constVar.name"
								:row-id="idOf(constVar)"
								:source="constVar.source"
								:value-state="constVar.valueState"
								@addVariable="recreate(constVar, $event)"
								@removeVariable="remove(constVar)"
							/>
						</q-intersection>
					</div>
					<empty-state
						v-if="
							constVariablesWithCurrentArchive.length === 0 &&
							filter &&
							constVariables?.variables.length > 0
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
				</div>
				<div v-if="userCanModify" class="tw:w-full">
					<transition
						enter-active-class="animated fadeIn"
						leave-active-class="animated fadeOut"
					>
						<save-panel
							v-if="
								(constVariables?.variables &&
									constVariables?.variables.length > 0) ||
								allDeleted
							"
							:blocked-text="blockedText"
							:save-enabled="isDifferent && !loading && !blockedText"
							@saveClicked="saveConstantVariables"
						/>
					</transition>
				</div>
			</q-card>
			<history-panel
				v-if="historyOpen"
				v-model="version"
				:can-modify="userCanModify"
				:current-variables="constVariables?.variables ?? []"
				:flags="[
					{ key: 'forced', label: 'forced' },
					{ key: 'addIfAbsent', label: 'add if missing' },
				]"
				:loading="historyLoading"
				:error="historyError"
				:restorable="differentThanShownVersion"
				:versions="constVariablesArchive"
				class="tw:flex-none"
				:context-label="contextLabel"
				:unsaved="isDifferent"
				@close="historyOpen = false"
				@locate="locateVariable"
				@retry="loadVersion(version)"
				@restore="fullRevert"
			/>
		</div>
	</div>
</template>

<script lang="ts" setup>
import {
	keepsSaved,
	passwordsBlockedText,
	savedVariable,
} from 'components/configuration/passwords';
import { computed, nextTick, onBeforeMount, Ref, ref, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import { useQuasar } from 'quasar';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import { basesStore } from 'stores/bases';
import { filterVariableRows } from 'components/configuration/filterVariableRows';
import ConstantVariableRow from 'components/constantVariables/constantVariableRow.vue';
import {
	ConfigurationVariableType,
	ConstantVariable,
	ConstantVariableValue,
	ConstantVariableValueToDisplay,
	valueAsString,
} from 'components/constantVariables/constantVariable';
import VariableActions from 'components/variableActions/variableActions.vue';
import { useVariableActions } from 'components/variableActions/useVariableActions';
import { describeVariable } from 'components/variableActions/variableDetails';
import VariableTreegrid from 'components/treegrid/variableTreegrid.vue';
import TreegridName from 'components/treegrid/treegridName.vue';
import TreegridNameHeader from 'components/treegrid/treegridNameHeader.vue';
import { useVariableViews } from 'components/treegrid/useVariableViews';
import { firstByName } from 'components/configuration/firstByName';
import SavePanel from 'components/basic/savePanel.vue';
import NewVariableDialog from 'components/configuration/newVariableDialog.vue';
import { useVariableCreation } from 'components/configuration/useVariableCreation';
import type { VariableGroupId } from 'components/configuration/variableHierarchy';
import HistoryPanel from 'components/configuration/historyPanel.vue';
import InfoTip from 'components/basic/infoTip.vue';
import EmptyState from 'components/basic/emptyState.vue';
import { Import } from 'components/models';
import {
	exportedFile,
	importedVariables,
	ImportError,
} from 'components/configuration/variablesFile';
import { userStore } from 'stores/user';
import { navigationStore } from 'stores/navigation';
import { cloneDeep } from 'lodash';
import { AxiosError } from 'axios';
import ConflictNotice from 'components/configuration/conflictNotice.vue';
import { changesBetween, Conflict } from 'components/configuration/conflict';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const baseSt = basesStore();
const userSt = userStore();
const navigationSt = navigationStore();

//====================================================
// Props
//====================================================
/**
 * Props interface for the constant variable panel component
 * @property {Array<ConfigurationModel>} configModel - Array of configuration models
 * @property {string | null} filter - Filter string for filtering variables
 * @property {boolean} showDiff - Whether to show differences between versions
 */
interface constantVariablePanelProps {
	configModel: Array<ConfigurationModel>;
	filter: string | null;
	showDiff: boolean;
}

const props = withDefaults(defineProps<constantVariablePanelProps>(), {
	configModel: () => [],
	filter: '',
	showDiff: true,
});

const emit = defineEmits(['clearFilter']);

//====================================================
// Data
//====================================================
/** Current constant variables configuration */
const constVariables: Ref<ConstantVariable | null> = ref(null);
/** Archive of past constant variable configurations */
const constVariablesArchive: Ref<Array<ConstantVariable>> = ref([]);
// A save refused because another version was saved meanwhile
const conflict: Ref<Conflict | null> = ref(null);
// The filter of the latest load, to read the newer version of a conflict
let latestFilter: any = {};
/** Loading state indicator */
const loading = ref(false);
// The first load ended, with the variables or with an error
const loaded = ref(false);

// The history panel is open, and an earlier version is being loaded in it
const historyOpen = ref(false);
const historyLoading = ref(false);
const historyError = ref(false);

// The last attempt to load the constant variables failed
const loadError = ref(false);
/** Currently displayed version index */

const version = ref(-1);

//====================================================
// beforeMounted
//====================================================
onBeforeMount(async () => {
	await getConstantVariables();
});

//====================================================
// Computed
//====================================================
/**
 * Index of the latest saved version, which the table is compared with
 */
const latestIndex = computed(() => {
	return constVariablesArchive.value.length - 1;
});

/**
 * Checks if all variables in current configuration are marked as deleted
 * @returns {boolean} True if all variables are deleted, false otherwise
 */
const allDeleted = computed(() => {
	if (constVariables.value) {
		return !constVariables.value.variables.some((el) => {
			return !el.deleted;
		});
	}

	return false;
});

/**
 * Determines if current user has rights to modify constant variables
 * @returns {boolean} True if user has admin rights or constantVariable.modify role
 */
const userCanModify = computed(() => {
	if (userSt.hasAdminRights) {
		return true;
	}

	return userSt.getRoles.includes('constantVariable.modify');
});

/**
 * Checks if current configuration differs from the latest saved version
 * @returns {boolean} True if changes are detected, false otherwise
 */
const isDifferent = computed(() => {
	return isDifferentThan();
});

const differentThanShownVersion = computed(() => {
	return isDifferentThan(version.value);
});

// Why saving is not possible now: passwords whose saved value cannot be
// decrypted and was not replaced
const blockedText = computed(() =>
	passwordsBlockedText(constVariables.value?.variables ?? []),
);

/**
 * Returns array of all variable names in current configuration
 * @returns {Array<string>} Array of variable names
 */
const constVariableNames = computed(() => {
	const array: Array<string> = [];

	if (constVariables.value?.variables) {
		constVariables.value.variables.forEach((el) => {
			array.push(el.name);
		});
	}

	return array;
});

/**
 * Combines current variables with an archived version and applies filtering
 * @returns {Array<ConstantVariableValueToDisplay>} Filtered and sorted array of variables
 */
const allRows = computed(() => {
	let array: Array<ConstantVariableValueToDisplay> = [];

	if (constVariables.value?.variables) {
		array = [...constVariables.value.variables];
	}

	const byName = firstByName(array);

	if (
		constVariablesArchive.value.length > 0 &&
		constVariablesArchive.value[latestIndex.value] &&
		constVariablesArchive.value[latestIndex.value]?.variables
	) {
		constVariablesArchive.value[latestIndex.value]?.variables.forEach(
			(archiveEl) => {
				if (!byName.has(archiveEl.name)) {
					const removed: ConstantVariableValueToDisplay = {
						name: archiveEl.name,
						addIfAbsent: archiveEl.addIfAbsent,
						forced: archiveEl.forced,
						type: archiveEl.type,
						value: archiveEl.value,
						valueKey: archiveEl.valueKey,
						source: archiveEl.source,
						valueState: archiveEl.valueState,
						deleted: true,
					};
					array.push(removed);
					byName.set(removed.name, removed);
				}
			},
		);
	}

	array.sort((a, b) => {
		return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
	});

	return array;
});

/**
 * The variables of the latest saved version, by name
 */
const latestByName = computed(() =>
	firstByName(constVariablesArchive.value[latestIndex.value]?.variables ?? []),
);

/**
 * The rows matching the filter
 */
const constVariablesWithCurrentArchive = computed(() =>
	filterVariableRows(allRows.value, props.filter),
);

/**
 * Determines if import functionality should be enabled
 * @returns {boolean} True if there are variables that can be imported
 */
const importEnabled = computed(() => {
	return (
		!!constVariables.value?.variables &&
		constVariables.value?.variables.length > 0
	);
});

//====================================================
// Methods
//====================================================
/**
 * Fetches constant variables and their history from the server
 * Initializes local state with retrieved data
 * @throws Will display error notification if request fails
 */
const getConstantVariables = async () => {
	creation.cancel();
	loadError.value = false;
	historyOpen.value = false;
	version.value = -1;
	constVariables.value = null;
	constVariablesArchive.value = [];
	navigationSt.allowNavigation();

	const rowsLimit = 20;

	if (!props.configModel) {
		return;
	}

	loading.value = true;

	const filter: any = {
		order: 'version DESC',
		include: ['member'],
		limit: rowsLimit,
		where: {},
	};

	baseSt.getBases.forEach((el) => {
		filter.where[el.name] = { $eq: null };
	});

	props.configModel.forEach((el) => {
		if (el) {
			filter.where[el.base] = el.name;
		}
	});

	latestFilter = filter;
	try {
		const response = await towerAxios.get(
			`constantVariables?filter=${JSON.stringify(filter, null, '')}`,
		);

		const countFilter = cloneDeep(filter);
		countFilter.limit = undefined;
		countFilter.order = undefined;
		const countResponse = await towerAxios.get(
			`constantVariables/count?filter=${JSON.stringify(countFilter, null, '')}`,
		);

		if (response.status === 200 && countResponse.status === 200) {
			constVariables.value = null;
			constVariablesArchive.value = [];
			if (response.data.length > 0) {
				// Deep copy
				constVariables.value = structuredClone(response.data[0]);
				if (countResponse.data > rowsLimit) {
					constVariablesArchive.value = [
						...[...Array(countResponse.data - rowsLimit).keys()].map(() => {
							return {} as ConstantVariable;
						}),
						...response.data.reverse(),
					];
				} else {
					constVariablesArchive.value = response.data.reverse();
				}

				if (constVariablesArchive.value.length > 0) {
					version.value = constVariablesArchive.value.length - 1;
				}
			}
		}
	} catch (e) {
		loadError.value = true;
	}

	loading.value = false;
	loaded.value = true;
};

/**
 * Removes variable from current configuration by name
 * @param {string} variableName - Name of variable to remove
 */
const removeConstantVariable = (variableName: string) => {
	if (constVariables.value) {
		constVariables.value.variables = constVariables.value?.variables.filter(
			(el) => {
				return el.name !== variableName;
			},
		);
	}
};

/**
 * Adds new variable to current configuration
 * Creates new configuration if none exists
 * @param {ConstantVariableValueToDisplay} variable - Variable to add
 */
const addNewConstantVariable = (variable: ConstantVariableValueToDisplay) => {
	if (constVariables.value) {
		constVariables.value.variables.push(variable);
	} else {
		constVariables.value = {
			effectiveDate: new Date(),
			id: '',
			variables: [variable],
		};

		props.configModel.forEach((el) => {
			if (el && constVariables.value) {
				(constVariables.value as any)[el.base] = el.name;
			}
		});
	}
};

/**
 * Saves current configuration to the server
 * @throws Will display error notification if save fails
 */
const saveConstantVariables = async (basedOn?: unknown): Promise<boolean> => {
	// The version the draft is based on: the latest loaded, unless the user
	// chose to save over a newer one. The backend refuses a stale one with 409.
	const basedOnVersion =
		typeof basedOn === 'number'
			? basedOn
			: (constVariablesArchive.value[latestIndex.value]?.version ?? 0);
	loading.value = true;
	let saved = false;

	if (constVariables.value) {
		const full: any = {
			variables: [],
			basedOnVersion,
		};

		// Passwords: a new value, or the saved one kept
		constVariables.value.variables.forEach((el) => {
			full.variables.push(
				savedVariable({
					name: el.name,
					type: el.type,
					value: el.value,
					valueKey: el.valueKey,
					addIfAbsent: el.addIfAbsent,
					forced: el.forced,
					source: el.source,
				}),
			);
		});

		baseSt.getBases.forEach((el) => {
			if (constVariables.value && (constVariables.value as any)[el.name]) {
				full[el.name] = (constVariables.value as any)[el.name];
			}
		});

		try {
			const response = await towerAxios.post('constantVariables', full);
			if (response.status === 201) {
				saved = true;
				conflict.value = null;
				await getConstantVariables();

				$q.notify({
					color: 'positive',
					position: 'top',
					icon: 'sym_o_check',
					message: 'Constant variables saved correctly',
				});
			}
		} catch (e) {
			if (e instanceof AxiosError && e.response?.status === 409) {
				await showConflict(
					basedOnVersion,
					Number(e.response.data?.currentVersion),
				);
			} else {
				const detail =
					e instanceof AxiosError && e.response?.status === 403
						? `: ${e.response.data?.message}`
						: '';
				$q.notify({
					color: 'negative',
					position: 'top',
					icon: 'sym_o_error',
					message: `Error saving constant variables${detail}`,
				});
			}
		}
	}

	loading.value = false;
	return saved;
};

/**
 * Shows what the newer version changed, compared with the version the draft
 * is based on. The draft is kept.
 */
const showConflict = async (basedOn: number, current: number) => {
	const before =
		constVariablesArchive.value[latestIndex.value]?.variables ?? [];
	try {
		const filter = { ...latestFilter, limit: 1 };
		const response = await towerAxios.get(
			`constantVariables?filter=${JSON.stringify(filter, null, '')}`,
		);
		const newer = response.data?.[0];
		conflict.value = {
			basedOn,
			current: newer?.version ?? current,
			changes: changesBetween(before as any, newer?.variables ?? []),
		};
	} catch {
		conflict.value = { basedOn, current, changes: [], unknown: true };
	}
};

// The user chose the newer version: the draft is dropped
const loadNewerVersion = async () => {
	conflict.value = null;
	await getConstantVariables();
};

/**
 * The variables of the editor, unsaved edits included, as a file without
 * values of passwords (docs/import-export-4.0.md)
 */
const exportConfiguration = (models: Record<string, string>) => {
	if (!constVariables.value?.variables) {
		return;
	}

	return exportedFile(
		'constantVariables',
		models,
		constVariablesArchive.value[latestIndex.value]?.version,
		constVariables.value.variables,
	);
};

/**
 * The saved version an export with passwords is made from: the latest
 */
const savedVersionId = computed(
	() => constVariablesArchive.value[latestIndex.value]?._id ?? '',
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
			'constantVariables',
			constVariables.value?.variables ?? [],
			constVariablesArchive.value[latestIndex.value]?.variables ?? [],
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
			if (!constVariables.value) {
				constVariables.value = {
					effectiveDate: new Date(),
					id: '',
					variables: [],
				};
			}
			constVariables.value.variables =
				imported.variables as Array<ConstantVariableValue>;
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
 * Reverts current configuration to the selected archive version
 * Copies all variables from archive version to current configuration
 */
const fullRevert = () => {
	if (constVariables.value && constVariablesArchive.value[version.value]) {
		constVariables.value.variables = [];
		grouping.redetect();
		constVariablesArchive.value[version.value]?.variables.forEach((el) => {
			constVariables.value?.variables.push({
				name: el.name,
				type: el.type,
				value: el.value,
				valueKey: el.valueKey,
				forced: el.forced,
				addIfAbsent: el.addIfAbsent,
				// A password comes back with the value saved in that version
				source: el.source,
				valueState: el.valueState,
			});
		});
	}
};

/**
 * Compares current configuration with specified version
 * @param {number} [version] - Version to compare against, defaults to latest
 * @returns {boolean} True if configurations differ, false otherwise
 */
const isDifferentThan = (version?: number) => {
	if (
		constVariablesArchive.value.length === 0 &&
		constVariables.value?.variables.length === 0
	) {
		return false;
	}

	if (
		constVariablesArchive.value.length === 0 &&
		constVariables.value?.variables.length !== 0
	) {
		return true;
	}

	if (constVariablesArchive.value.length > 0) {
		const currentVersion = version ?? constVariablesArchive.value.length - 1;
		const currentVariables = constVariablesArchive.value[currentVersion];

		if (!currentVariables || !currentVariables.variables) {
			return false;
		}

		if (
			currentVariables.variables.length !==
			constVariables.value?.variables.length
		) {
			return true;
		}

		const localByName = firstByName(constVariables.value?.variables ?? []);
		return currentVariables.variables.some((el) => {
			const local = localByName.get(el.name);

			if (!local) {
				return true;
			} else {
				if (
					local.type === ConfigurationVariableType.PASSWORD &&
					el.type === ConfigurationVariableType.PASSWORD &&
					el.value === undefined
				) {
					// Values of passwords are not here: only whether the saved one
					// of that version is kept
					return (
						!keepsSaved(local, el) ||
						local.forced !== el.forced ||
						local.addIfAbsent !== el.addIfAbsent
					);
				}
				if (local.type === 'AWS SM') {
					if (local.valueKey !== el.valueKey) {
						return true;
					}
				}
				return (
					local.type !== el.type ||
					local.forced !== el.forced ||
					valueAsString(local.value) !== valueAsString(el.value) ||
					local.addIfAbsent !== el.addIfAbsent
				);
			}
		});
	}

	return false;
};

//====================================================
// Watch
//====================================================
watch(
	() => props.configModel,
	() => {
		// It was about other constant variables
		conflict.value = null;
		return getConstantVariables();
	},
	{
		immediate: false,
		deep: true,
	},
);

watch(isDifferent, (current) => {
	if (current && !loading.value) {
		navigationSt.preventNavigation();
	} else {
		navigationSt.allowNavigation();
	}
});

const loadVersion = async (current: number) => {
	if (
		constVariablesArchive.value[current] &&
		!constVariablesArchive.value[current].variables
	) {
		historyLoading.value = true;
		historyError.value = false;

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
			if (el) {
				filter.where[el.base] = el.name;
			}
		});

		try {
			const response = await towerAxios.get(
				`constantVariables?filter=${JSON.stringify(filter, null, '')}`,
			);

			if (response.status === 200) {
				if (response.data.length > 0) {
					constVariablesArchive.value[current] = response.data[0];
				}
			}
		} catch (e) {
			historyError.value = true;
		}

		historyLoading.value = false;
	}
};
watch(version, loadVersion);

//====================================================
// Expose
//====================================================
/**
 * There are no constant variables and no history yet
 */
const isEmpty = computed(() => {
	return (
		(!constVariablesArchive.value ||
			constVariablesArchive.value.length === 0) &&
		!constVariables.value?.variables?.length
	);
});

/**
 * Opens or closes the history, showing the latest version first
 */
const toggleHistory = () => {
	historyOpen.value = !historyOpen.value;
	if (historyOpen.value) {
		version.value = latestIndex.value;
	}
};

/**
 * There is at least one saved version to show in the history
 */
const hasHistory = computed(() => {
	return constVariablesArchive.value.length > 0;
});

/**
 * Number, date and author of the latest saved version
 */
const versionSummary = computed(() => {
	const latest = constVariablesArchive.value[latestIndex.value];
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
		shown: constVariablesWithCurrentArchive.value.filter((el) => !el.deleted)
			.length,
		total: allRows.value.filter((el) => !el.deleted).length,
	};
});

//====================================================
// Table and tree of variables
//====================================================
const groupingTarget = computed(() => ({
	kind: 'constants' as const,
	path: props.configModel.map((el) => ({ base: el.base, value: el.name })),
}));

const {
	grouping,
	tree,
	treegrid,
	treeRow,
	idOf,
	rowOf,
	groupsAbove,
	showInTree,
	locate,
	naming,
	controls,
} = useVariableViews({
	target: () => groupingTarget.value,
	rows: () => allRows.value,
	matching: () => constVariablesWithCurrentArchive.value,
	filter: () => props.filter ?? '',
	loading: () => loading.value,
});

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
	if (!constVariablesWithCurrentArchive.value.some((el) => el.name === name)) {
		emit('clearFilter');
		await nextTick();
	}
	const found = await locate(name);

	highlighted.value = name;
	clearTimeout(highlightTimer);
	highlightTimer = setTimeout(() => {
		highlighted.value = '';
	}, 2500);
	return found;
};

//====================================================
// Adding a constant
//====================================================
// New constants are forced and added if missing unless the user turns it off
const newForced = ref(true);
const newAddIfAbsent = ref(true);

const creation = useVariableCreation(
	{ grouping, showInTree },
	{
		allowed: () =>
			!!userCanModify.value &&
			!loading.value &&
			!loadError.value &&
			grouping.ready.value,
		add: (variable) =>
			addNewConstantVariable({
				...(variable as ConstantVariableValueToDisplay),
				forced: newForced.value,
				addIfAbsent: newAddIfAbsent.value,
				isNew: true,
			}),
		isShown: (name) =>
			constVariablesWithCurrentArchive.value.some((el) => el.name === name),
		clearFilter: () => emit('clearFilter'),
		locate: locateVariable,
	},
);

const startAdding = (group?: VariableGroupId) => {
	newForced.value = true;
	newAddIfAbsent.value = true;
	creation.start(group);
};

//====================================================
// Actions of the variables and their groups
//====================================================
const actions = useVariableActions(
	{ grouping, tree, treegrid, naming, groupsAbove },
	{
		locked: () => loading.value,
		canAdd: () => !!userCanModify.value,
		addTo: (group) => startAdding(group),
		row: rowOf,
		describe: (row: ConstantVariableValueToDisplay, separator) =>
			describeVariable(row, {
				saved: latestByName.value.get(row.name),
				separator,
				flags: true,
			}),
	},
);

// These replace the button that was pressed, or its whole row
const remove = (row: ConstantVariableValueToDisplay) => {
	void actions.keepFocus(idOf(row));
	removeConstantVariable(row.name);
};
const recreate = (
	row: ConstantVariableValueToDisplay,
	variable: ConstantVariableValueToDisplay,
) => {
	void actions.keepFocus(idOf(row));
	addNewConstantVariable(variable);
};

// Saving from the unsaved-changes dialog
const canSaveNow = computed(() => isDifferent.value && !loading.value);

defineExpose({
	loaded,
	locateVariable,
	save: () => saveConstantVariables(),
	canSaveNow,
	startAdding: () => startAdding(),
	variableCount,
	loadError,
	versionSummary,
	toggleHistory,
	historyOpen,
	hasHistory,
	importConfiguration,
	exportConfiguration,
	savedVersionId,
	userCanModify,
	importEnabled,
	...controls,
});
</script>

<style scoped></style>
