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
	<div class="tw:h-full tw:max-h-full tw:flex tw:flex-col tw:overflow-auto">
		<!-- Export with passwords: a file anyone can read the passwords from -->
		<q-dialog v-model="exportDialog" persistent>
			<q-card class="tw:w-120">
				<q-card-section>
					<div class="text-h6">Export with passwords?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-2">
					<div class="tw:text-negative">
						The file will contain the passwords in plain text. Anyone who gets
						it can read them.
					</div>
					<div>
						It is made from the saved version: unsaved changes are not included.
					</div>
					<div class="tw:text-secondary">
						The export is recorded in the audit log.
					</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						color="negative"
						flat
						label="Export with passwords"
						@click="runExportWithPasswords"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<!-- What an import changes, before it replaces the variables -->
		<q-dialog
			:model-value="!!pendingImport"
			persistent
			@update:model-value="(open) => !open && (pendingImport = null)"
		>
			<q-card v-if="pendingImport" class="tw:w-120">
				<q-card-section>
					<div class="text-h6">Import variables?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-2">
					<div>
						From {{ pendingImport.summary.source }}. The variables in the table
						are replaced; nothing is saved until you save.
					</div>
					<template v-for="group of importGroups" :key="group.label">
						<div v-if="group.names.length > 0">
							<strong>{{ group.label }} ({{ group.names.length }})</strong>:
							{{ group.names.slice(0, 20).join(', ')
							}}{{ group.names.length > 20 ? ', …' : '' }}
						</div>
					</template>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						flat
						label="Replace variables"
						@click="applyImport"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<div>
			<h1>{{ title }}</h1>
			<p class="tower-page-description">{{ description }}</p>
			<configuration-navigator
				:open-label-of="openLabelOf"
				:selection="selection"
				@change="onPathChange"
			>
				<template #actions>
					<pin-path-button v-if="shown" :path="shownPath" />
					<q-btn
						class="tower-btn-secondary"
						flat
						icon="sym_o_account_tree"
						label="Browse hierarchy"
						no-caps
						@click="browsing = true"
					/>
					<find-path-button />
				</template>
				<template v-if="shown" #footer>
					<!-- Flashes when what is shown changes -->
					<span :key="contextKey" class="tower-flash tower-meta">
						<template v-if="versionSummary">
							<span class="tower-meta__version"
								>Version #{{ versionSummary.version }}</span
							>
							<span v-if="versionSummary.date" class="tower-meta__item">
								<q-icon aria-hidden="true" name="sym_o_history" />
								{{ versionSummary.date }}
							</span>
							<span v-if="versionSummary.author" class="tower-meta__item">
								<q-icon aria-hidden="true" name="sym_o_person" />
								<span class="sr-only">by</span>
								{{ versionSummary.author }}
							</span>
						</template>
						<span v-else class="tower-meta__item">Not saved yet</span>
					</span>
				</template>
			</configuration-navigator>
			<hierarchy-browser
				v-model="browsing"
				:confirmation-of="confirmationOf"
				:selection="selection"
				@apply="onPathChange"
			/>
		</div>
		<transition
			enter-active-class="animated fadeIn"
			leave-active-class="animated fadeOut"
		>
			<section v-if="shown" :aria-label="title" class="tower-data-card">
				<search-toolbar
					v-model:filter="filter"
					:showDiffEnabled="false"
					:exportEnabled="exportEnabled"
					:exportWithPasswordsEnabled="!!savedVersionId"
					:importEnabled="importEnabled"
					:showTitle="false"
					filter-label="Filter variables"
					:title="title"
					class="tower-data-card__header"
					@exportClicked="exportConfiguration"
					@exportWithPasswordsClicked="confirmExportWithPasswords"
					@importClicked="importConfiguration"
				>
					<template #afterFilter>
						<span
							v-if="variableCount.total > 0"
							aria-live="polite"
							class="tower-filter-count"
						>
							{{
								filter
									? `${variableCount.shown} of ${variableCount.total}`
									: variableCount.total
							}}
							{{ variableCount.total === 1 ? 'variable' : 'variables' }}
						</span>
						<q-btn
							v-if="canAddVariables"
							class="tw:bg-action"
							flat
							icon="sym_o_add"
							label="Add variable"
							@click="startAdding"
						/>
						<template v-if="currentPanel">
							<segmented-control
								:model-value="currentPanel.groupingView"
								:options="viewOptions"
								label="View"
								@update:model-value="currentPanel.setGroupingView"
							/>
							<grouping-menu
								v-if="currentPanel.groupingView === 'tree'"
								:custom="currentPanel.customSeparator"
								:detected="currentPanel.detectedSeparator"
								:subject="
									shownKind === 'constants'
										? 'these constants'
										: 'this configuration'
								"
								@reset="currentPanel.resetSeparator"
								@save="currentPanel.saveSeparator"
							/>
						</template>
					</template>
					<template #beforeImport>
						<q-btn
							v-if="hasHistory"
							:aria-pressed="historyOpen"
							:class="{ 'tower-btn-secondary--on': historyOpen }"
							class="tower-btn-secondary"
							flat
							icon="sym_o_history"
							label="History"
							@click="toggleHistory"
						/>
						<q-btn
							v-if="hasHistory && configurationPanel"
							:aria-pressed="deliveriesOpen"
							:class="{ 'tower-btn-secondary--on': deliveriesOpen }"
							class="tower-btn-secondary"
							flat
							icon="sym_o_local_shipping"
							label="Deliveries"
							@click="toggleDeliveries"
						/>
						<q-btn
							v-if="
								promotionCandidates.length > 0 && shownKind === 'configuration'
							"
							class="tower-btn-secondary"
							flat
							icon="sym_o_stairs"
							label="Promotion candidates"
							@click="showPromotionCandidatesDialog"
						/>
					</template>
				</search-toolbar>
				<!-- A new panel for each path: nothing loaded or edited for one
				     path is shown under another -->
				<constant-variable-panel
					v-if="shownKind === 'constants'"
					:key="shownKey"
					ref="constVariablePanel"
					@clear-filter="filter = ''"
					:config-model="currentBaseModels"
					:filter="filter"
					:showDiff="showDiff"
				/>
				<configuration-panel
					v-else
					:key="shownKey"
					ref="configurationPanel"
					:config-model="currentBaseModels"
					:filter="filter"
					:showDiff="showDiff"
					@update:promotion-candidates="setPromotionCandidates"
					@clear-filter="filter = ''"
				></configuration-panel>
			</section>
			<div v-else-if="modelsSt.loaded" class="tower-empty-hint">
				<p class="tw:m-0">{{ hint }}</p>
				<q-btn
					v-if="draftDiffers && routeSegments.length > 0"
					class="tower-btn-secondary tw:mt-3"
					flat
					:label="`Back to ${pathText(routeSegments)}`"
					no-caps
					@click="selection = routeSelection"
				/>
			</div>
		</transition>
	</div>
</template>

<script lang="ts" setup>
import FindPathButton from 'components/navigator/findPathButton.vue';
import PinPathButton from 'components/navigator/pinPathButton.vue';
import { PathValues, pathPreferencesStore } from 'stores/pathPreferences';
import HierarchyBrowser, {
	BrowserConfirmation,
} from 'components/navigator/hierarchyBrowser.vue';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import {
	computed,
	markRaw,
	onBeforeUnmount,
	onMounted,
	Ref,
	ref,
	watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import GroupingMenu from 'components/configuration/groupingMenu.vue';
import SearchToolbar from 'components/configuration/searchToolbar.vue';
import ConstantVariablePanel from 'components/constantVariables/constantVariablePanel.vue';
import ConfigurationPanel from 'components/configuration/configurationPanel.vue';
import ConfigurationNavigator from 'components/navigator/configurationNavigator.vue';
import fileDownload from 'js-file-download';
import {
	exportWithPasswords,
	ImportSummary,
} from 'components/configuration/variablesFile';
import { Import } from 'components/models';
import { Configuration } from 'components/configuration/configuration';
import { basesStore } from 'stores/bases';
import { configurationModelsStore } from 'stores/configurationModels';
import { navigationStore, UnsavedEditor } from 'stores/navigation';
import { towerAxios } from 'boot/axios';
import {
	applicableBases,
	emptyModel,
	emptySelection,
	isValid,
	kindOf,
	PathContext,
	PathKind,
	PathSegment,
	PathSelection,
	pathKey,
	pathText,
	segmentsOf,
	selectionOfUrl,
	urlOf,
	valueText,
} from 'components/navigator/configurationPath';

//====================================================
// Data
//====================================================
const filter: Ref<string | null> = ref('');
const constVariablePanel: Ref<typeof ConstantVariablePanel | null> = ref(null);
const configurationPanel: Ref<typeof ConfigurationPanel | null> = ref(null);
const showDiff = ref(true);

const viewOptions = [
	{ label: 'Table', value: 'table' },
	{ label: 'Tree', value: 'tree' },
];

const promotionCandidates: Ref<Array<Configuration>> = ref([]);

const baseSt = basesStore();
const modelsSt = configurationModelsStore();
const navigationSt = navigationStore();
const route = useRoute();
const router = useRouter();
const $q = useQuasar();

//====================================================
// Path
//====================================================
const context = computed<PathContext>(() => ({
	bases: baseSt.getBases,
	models: modelsSt.byBase,
}));

// What is shown comes from the URL; the path bar shows the selection, which
// differs from it only while it cannot be opened
const routeSelection = computed(() =>
	selectionOfUrl(
		`${route.params.configurationPath ?? ''}`.split('/'),
		context.value,
	),
);
const routeSegments = computed(() =>
	segmentsOf(routeSelection.value, context.value),
);

const selection: Ref<PathSelection> = ref(emptySelection());
const segments = computed(() => segmentsOf(selection.value, context.value));

const draftDiffers = computed(
	() => pathKey(segments.value) !== pathKey(routeSegments.value),
);

const shownKind = computed(() =>
	modelsSt.loaded && !draftDiffers.value && isValid(routeSegments.value)
		? kindOf(routeSegments.value, context.value)
		: 'none',
);
const shown = computed(() => shownKind.value !== 'none');
const shownKey = computed(() => pathKey(routeSegments.value));
// The path shown, as pinned and recent paths keep it
const shownPath = computed<PathValues>(() =>
	routeSegments.value.map((el) => ({ base: el.base.name, value: el.name })),
);

// Recent paths: each path shown, once it is shown
const preferencesSt = pathPreferencesStore();
let visited = '';
watch(
	[shownKey, shownKind],
	([key, kind]) => {
		if (kind !== 'none' && key !== visited) {
			visited = key;
			void preferencesSt.visit(towerAxios, { kind, path: shownPath.value });
		}
	},
	{ immediate: true },
);

// The values of the path, as the panels take them
const currentBaseModels = computed<Array<ConfigurationModel>>(() =>
	routeSegments.value.map((el) => el.model ?? emptyModel(el.base.name)),
);

/**
 * A level above opens its constant variables
 */
const openLabelOf = (prefix: Array<PathSegment>) => {
	const last = prefix[prefix.length - 1];
	return last && kindOf(prefix, context.value) === 'constants'
		? `Open constants at ${last.base.name}: ${valueText(last.name)}`
		: null;
};

const browsing = ref(false);

// Browse hierarchy opens what the selected path is
const confirmationOf = (
	path: Array<PathSegment>,
	kind: PathKind,
	valid: boolean,
): BrowserConfirmation => {
	if (kind === 'configuration') {
		return {
			label: 'Open configuration',
			reason: valid ? undefined : 'Change the values marked first.',
		};
	}
	if (kind === 'constants') {
		return {
			label: 'Open constants',
			reason: valid ? undefined : 'Change the values marked first.',
		};
	}
	return {
		label: 'Open',
		reason:
			path.length === 0
				? 'Choose a value first.'
				: 'Choose a value other than Empty value for the last base.',
	};
};

/**
 * A change of the path: after the unsaved changes are saved or discarded,
 * the path is opened when it can be; otherwise it stays in the path bar,
 * with what to change, and nothing is shown.
 */
const onPathChange = (next: PathSelection) => {
	const nextSegments = segmentsOf(next, context.value);
	if (pathKey(nextSegments) === pathKey(segments.value)) {
		selection.value = next;
		return;
	}

	navigationSt.guard(pathText(nextSegments) || 'an empty path', () => {
		selection.value = next;
		if (
			isValid(nextSegments) &&
			kindOf(nextSegments, context.value) !== 'none' &&
			pathKey(nextSegments) !== pathKey(routeSegments.value)
		) {
			void router.push(`/configuration${urlOf(nextSegments)}`);
		}
	});
};

// The URL changed (or the values were loaded): the path bar follows it,
// keeping the values it holds for bases that do not apply now
watch(
	() => pathKey(routeSegments.value),
	() => {
		if (pathKey(segments.value) !== pathKey(routeSegments.value)) {
			selection.value = routeSelection.value;
		}
	},
	{ immediate: true },
);

/**
 * Why nothing is shown, and what to do
 */
const hint = computed(() => {
	const path = segments.value;
	if (path.length === 0) {
		return `Choose ${baseSt.getBases[0]?.name ?? 'a value'} above to see its constant variables, or a value of every base to see a configuration.`;
	}
	if (!isValid(path)) {
		return 'This path cannot be opened. Change the values marked above.';
	}
	const values = Object.fromEntries(path.map((el) => [el.base.name, el.name]));
	const next = applicableBases(context.value, values)[path.length];
	return next
		? `Constant variables are set at a value, not at Empty value. Choose ${next.name}, or change a value above.`
		: 'Choose a value other than Empty value above.';
});

// Saving from the unsaved-changes dialog saves what is shown
const editor: UnsavedEditor = markRaw({
	label: () => pathText(routeSegments.value) || 'this page',
	canSave: () => !!currentPanel.value?.canSaveNow,
	save: async () => (await currentPanel.value?.save()) === true,
});

onMounted(() => {
	navigationSt.registerEditor(editor);
	void modelsSt.load(towerAxios);
	void preferencesSt.load(towerAxios);
});

onBeforeUnmount(() => navigationSt.unregisterEditor(editor));

//====================================================
// Methods
//====================================================
/**
 * The user can add variables to the configuration shown
 */
const canAddVariables = computed(() => {
	const panel = constVariablePanel.value ?? configurationPanel.value;
	return !!panel?.userCanModify && !panel?.loadError;
});

/**
 * The panel shown: configuration or constant variables
 */
const currentPanel = computed(() => {
	return constVariablePanel.value ?? configurationPanel.value;
});

/**
 * A variable named by the link (?variable=, as Find variable opens it):
 * located and highlighted once the variables are shown, then taken out of
 * the address. Nothing is changed or revealed.
 */
watch(
	() => [route.query.variable, currentPanel.value?.loaded] as const,
	async ([name, loaded]) => {
		if (typeof name !== 'string' || name === '' || !loaded) {
			return;
		}
		const query = { ...route.query };
		delete query.variable;
		// By path: a route with its parameter would encode the slashes in it
		await router.replace({ path: route.path, query, hash: route.hash });
		if (!(await currentPanel.value?.locateVariable(name))) {
			$q.notify({
				color: 'warning',
				position: 'top',
				icon: 'sym_o_info',
				message: `${name} is not defined here now: it may have been renamed, removed, or hidden by a filter.`,
			});
		}
	},
	{ immediate: true },
);

/**
 * The values chosen, as text
 */
const contextKey = computed(() => shownKey.value);

/**
 * What the page shows, in a sentence
 */
const description = computed(() => {
	const last = routeSegments.value[routeSegments.value.length - 1];
	if (!shown.value || !last) {
		return 'Choose values above to see the effective configuration or the constants of a level.';
	}

	return shownKind.value === 'configuration'
		? 'Effective configuration for the selected hierarchy, including inherited constants.'
		: `Manage constants defined at ${last.base.name}: ${valueText(last.name)} and inherited by descendant configurations.`;
});

/**
 * Number of variables shown and in all
 */
const variableCount = computed(() => {
	return currentPanel.value?.variableCount ?? { shown: 0, total: 0 };
});

/**
 * The latest saved version of what is shown
 */
const versionSummary = computed(
	() => currentPanel.value?.versionSummary ?? null,
);

/**
 * There are saved versions to show in the history
 */
const hasHistory = computed(() => !!currentPanel.value?.hasHistory);

/**
 * The history panel is open
 */
const historyOpen = computed(() => !!currentPanel.value?.historyOpen);

/**
 * Opens or closes the history panel
 */
const deliveriesOpen = computed(
	() => !!configurationPanel.value?.deliveriesOpen,
);

const toggleDeliveries = () => {
	configurationPanel.value?.toggleDeliveries();
};

const toggleHistory = () => {
	currentPanel.value?.toggleHistory();
};

/**
 * Opens the dialog adding a variable
 */
const startAdding = () => {
	(constVariablePanel.value ?? configurationPanel.value)?.startAdding();
};

/**
 * Exports configuration data as a JSON file.
 *
 * This function collects configuration data from one of the available panels
 * (`constVariablePanel` or `configurationPanel`) and processes the data for download.
 * The filename is dynamically generated based on the selected configuration panel
 * and additional values from `baseModelComputed`. If the filename exceeds 123
 * characters, it is truncated to 122 characters and appended with `.json`.
 *
 * Preconditions:
 * - At least one of `constVariablePanel.value` or `configurationPanel.value` must be defined and have a valid `exportConfiguration` method.
 * - The `baseModelComputed.value` should contain an object with enumerable properties to append to the filename.
 *
 * Postconditions:
 * - A file download is triggered for the generated configuration data with the constructed filename.
 *
 * Behavior:
 * - If `constVariablePanel.value` exists, its exported data is used, and the base filename is set to `constVariables`.
 * - If only `configurationPanel.value` exists, its exported data is used, and the base filename is set to `configuration`.
 * - Additional identifiers from `baseModelComputed.value` are appended to the filename.
 * - The file is downloaded only if data is successfully retrieved.
 */
const exportFilename = (withPasswords: boolean) => {
	let filename = constVariablePanel.value ? 'constVariables' : 'configuration';
	Object.values(baseModelComputed.value).forEach((el) => {
		filename += `-${el}`;
	});
	if (withPasswords) {
		filename += '-with-passwords';
	}

	if (filename.length >= 123) {
		filename = filename.substring(0, 122);
	}

	return `${filename}.json`;
};

const exportConfiguration = () => {
	const data = (
		constVariablePanel.value ?? configurationPanel.value
	)?.exportConfiguration(baseModelComputed.value);

	if (data) {
		fileDownload(data, exportFilename(false));
	}
};

// The saved version, for an export with passwords
const savedVersionId = computed(
	(): string =>
		(constVariablePanel.value ?? configurationPanel.value)?.savedVersionId ??
		'',
);

/**
 * Export with passwords: by the server, from the saved version, after a
 * confirmation (docs/import-export-4.0.md)
 */
const exportDialog = ref(false);
const confirmExportWithPasswords = () => {
	if (savedVersionId.value) {
		exportDialog.value = true;
	}
};

const runExportWithPasswords = async () => {
	const id = savedVersionId.value;
	if (!id) {
		return;
	}
	const kind = constVariablePanel.value ? 'constantVariables' : 'configuration';
	const filename = exportFilename(true);

	try {
		const { data, omitted } = await exportWithPasswords(kind, id);
		fileDownload(data, filename);
		if (omitted > 0) {
			$q.notify({
				color: 'warning',
				position: 'top',
				message: `${omitted} ${omitted === 1 ? 'password' : 'passwords'} could not be decrypted and ${omitted === 1 ? 'was' : 'were'} left out`,
			});
		}
	} catch {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'The export with passwords failed',
		});
	}
};

/**
 * Handles the import configuration for a given import detail.
 *
 * This function checks for the existence of `constVariablePanel.value` or `configurationPanel.value`
 * and initiates their respective `importConfiguration` method with the provided `importDetails` parameter.
 *
 * @function
 * @param {Import} importDetails - The import details used to configure the import process.
 */
const pendingImport: Ref<{
	summary: ImportSummary;
	apply: () => void;
} | null> = ref(null);

const importConfiguration = (importDetails: Import) => {
	pendingImport.value =
		(constVariablePanel.value ?? configurationPanel.value)?.importConfiguration(
			importDetails,
		) ?? null;
};

const importGroups = computed(() => {
	const summary = pendingImport.value?.summary;
	return summary
		? [
				{ label: 'Added', names: summary.added },
				{ label: 'Changed', names: summary.changed },
				{ label: 'Removed', names: summary.removed },
				{ label: 'Saved passwords kept', names: summary.passwordsKept },
				{ label: 'Passwords replaced', names: summary.passwordsReplaced },
				{
					label: 'Passwords that need a value',
					names: summary.passwordsRequired,
				},
			]
		: [];
});

const applyImport = () => {
	pendingImport.value?.apply();
	pendingImport.value = null;
};

/**
 * Displays the promotion candidates dialog if the `configurationPanel` object has a valid value.
 * This function checks whether the `configurationPanel` is defined and invokes the
 * `showPromotionCandidatesDialog` method on its `value` property, if available.
 */
const showPromotionCandidatesDialog = () => {
	if (configurationPanel.value) {
		configurationPanel.value.showPromotionCandidatesDialog();
	}
};

/**
 * Sets the list of promotion candidates.
 *
 * This function updates the `promotionCandidates` with the provided array of `Configuration` objects.
 *
 * @param {Array<Configuration>} value - The array of `Configuration` objects to set as promotion candidates.
 */
const setPromotionCandidates = (value: Array<Configuration>) => {
	promotionCandidates.value = value;
};

//====================================================
// Computed
//====================================================
const title = computed(() =>
	shownKind.value === 'constants' ? 'Constant variables' : 'Configuration',
);

// Values of the path by base, for file names
const baseModelComputed = computed(() =>
	Object.fromEntries(routeSegments.value.map((el) => [el.base.name, el.name])),
);

/**
 * importEnabled
 */
const exportEnabled = computed(() => {
	if (constVariablePanel.value) {
		return constVariablePanel.value.importEnabled;
	} else if (configurationPanel.value) {
		return configurationPanel.value.importEnabled;
	} else {
		return false;
	}
});

/**
 * exportEnabled
 */
const importEnabled = computed(() => {
	if (constVariablePanel.value) {
		return constVariablePanel.value.userCanModify;
	} else if (configurationPanel.value) {
		return configurationPanel.value.userCanModify;
	} else {
		return false;
	}
});
</script>

<style scoped></style>
