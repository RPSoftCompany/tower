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
		:class="[
			scroll
				? 'tower-compare--scroll'
				: `tw-grid-cols-${configs ? configs?.length * 2 + 1 : 1} ${
						hasScroll ? 'tw:mr-[0.65rem]' : ''
					}`,
			{ 'tower-compare-header--compact': compact },
		]"
		:style="columns"
		class="tower-table-header tw:grid tw:gap-3 tw:sticky tw:px-2 tw:top-0 tw:z-10 tw:bg-workspace tw:overflow-auto tw:max-h-full"
	>
		<div class="tower-compare-name tw:self-center">Name</div>
		<q-card
			v-for="config of configs"
			:id="config.id"
			:key="config.id"
			:draggable="configs ? configs.length > 1 : false"
			class="tw:bg-transparent tw:content-center tw:h-full tw:text-secondary tw:text-xs tw:font-normal tw:py-1 tw:min-h-14 tw:col-span-2"
			:class="{ 'tw:cursor-grab': configs ? configs.length > 1 : false }"
			flat
			square
			@dragend="dragStarted = false"
			@dragstart="onDragStart"
			@drop="onDrop"
		>
			<div
				v-if="dragStarted"
				:id="config.id"
				class="tw:absolute dropCover"
				@dragover="allowDrop"
			></div>
			<q-inner-loading :showing="config.loading">
				<q-spinner-clock color="secondary" size="2rem" />
			</q-inner-loading>
			<!-- A narrow window: the letter and the path; the version and the
			     actions are in the summary above -->
			<div
				v-if="compact && !config.loading"
				class="tower-compare-header__compact"
			>
				<span aria-hidden="true" class="tower-compare-reference">{{
					config.reference
				}}</span>
				<span aria-hidden="true" class="tower-path-text">{{
					config.path
				}}</span>
				<span class="sr-only">{{
					describe(config, configs?.indexOf(config) ?? 0)
				}}</span>
			</div>
			<template v-else-if="!config.loading">
				<div class="tw:flex tw:flex-1 tw:justify-center tw:self-center">
					<slot name="header" v-bind="config">
						<div class="tw:self-center">
							<q-btn
								:disable="config.version ? config.version <= 0 : true"
								class="tw:flex-none"
								flat
								icon="sym_o_chevron_left"
								aria-label="Previous version"
								padding="xs"
								@click="
									versionChanged(
										config.id,
										config.version ? config.version - 1 : 0,
									)
								"
							/>
						</div>
						<div
							class="tw:grow tw:flex tw:justify-center"
							v-if="
								config.configuration &&
								config.configuration[config.version ?? 0]
							"
						>
							<div>
								<div>
									{{ config.path }}
								</div>
								<div>
									Version #{{ config.version ? config.version + 1 : 1 }},
									created
									{{
										createdAt(
											config.configuration
												? config?.configuration[
														config?.version ? config?.version : 0
													]?.effectiveDate
												: undefined,
										)
									}}
									<template
										v-if="
											config.configuration
												? config.configuration[config.version as number]
														?.comment
												: false
										"
									>
										<div class="tw:mt-1 tw:text-xs tw:font-medium tw:text-ink">
											Comment:
										</div>
										<pre class="tw:mt-1 tw:text-xs tw:whitespace-pre-wrap">{{
											config.configuration
												? config.configuration[config.version as number]
														?.comment
												: ''
										}}</pre>
									</template>
								</div>
								<div class="tw:text-muted tw:text-xs">
									created by
									<span
										class="tw:font-medium"
										v-if="
											config.configuration
												? config.configuration[config.version as number]
														?.createdBy?.username
												: false
										"
										>{{ getUsernameForConfig(config) }}</span
									>
								</div>
							</div>
							<div class="tw:self-center tw:flex">
								<q-btn
									aria-label="Remove from comparison"
									flat
									icon="sym_o_close"
									padding="xs"
									@click="removeConfiguration(config.id)"
								/>
							</div>
						</div>
						<div class="tw:self-center">
							<q-btn
								:disable="
									config.version !== undefined && config.configuration
										? config.version >= config.configuration.length - 1
										: true
								"
								class="tw:flex-none"
								flat
								icon="sym_o_chevron_right"
								aria-label="Next version"
								padding="xs"
								@click="
									versionChanged(
										config.id,
										config.version ? config.version + 1 : 1,
									)
								"
							/>
						</div>
					</slot>
				</div>
			</template>
		</q-card>
	</div>
	<div
		ref="contentRef"
		:class="
			scroll
				? 'tower-compare--scroll'
				: `tw-grid-cols-${configs ? configs.length * 2 + 1 : 1}`
		"
		:style="columns"
		class="tw:grid tw:gap-x-3 tw:max-h-full tw:px-2"
	>
		<template v-for="variableName of filteredVariables" :key="variableName">
			<div
				class="tower-compare-cell tower-compare-name tw:self-stretch fullWordWrap tower-mono"
			>
				{{ variableName }}
			</div>
			<q-intersection
				once
				v-for="(config, index) of configs"
				:key="config.id"
				class="tw:col-span-2 tw:min-h-8 tower-compareTableIntersection"
				transition="fade"
			>
				<q-card
					class="tower-compare-cell tw:bg-transparent fullWordWrap tower-mono tw:flex tw:flex-wrap tw:h-full"
					flat
					square
				>
					<q-inner-loading
						:showing="
							config.loading || (dragStarted && draggedId === `${config.id}`)
						"
					>
						<span></span>
					</q-inner-loading>
					<template
						v-if="
							config &&
							!config.loading &&
							!(dragStarted && draggedId === `${config.id}`)
						"
					>
						<template
							v-if="
								config.configuration &&
								getVariableFromConfiguration(
									variableName,
									config.configuration[config.version ?? 0]?.variables ?? [],
								) === undefined
							"
						>
							<div class="tw:text-muted tw:self-center tw:font-sans">
								Variable doesn't exist in this version
							</div>
						</template>
						<template v-else-if="index > 0">
							<!-- Password values stay masked and are not compared. -->
							<template
								v-if="
									passwordComparisonUnavailable(
										variableName,
										config,
										configs?.[0],
									)
								"
							>
								<div class="tw:self-center tw:flex tw:gap-2 tw:flex-wrap">
									<span>{{
										getVariableFromConfiguration(
											variableName,
											variablesOf(config),
										)
									}}</span>
									<span class="tw:text-muted tw:font-sans">Not compared</span>
								</div>
							</template>
							<!-- One text, the parts inline: a part with a line break must
							     not become a block of its own -->
							<div
								v-else-if="showDiff"
								class="tw:self-center tw:min-w-0 tw:w-full tw:whitespace-pre-wrap"
							>
								<span
									v-for="(diff, diffIndex) of diffStrings(
										valueAsString(
											getVariableFromConfiguration(
												variableName,
												config?.configuration?.[config.version ?? 0]
													?.variables ?? [],
											),
										),
										valueAsString(
											getVariableFromConfiguration(
												variableName,
												configs?.[0]?.configuration?.[configs[0]?.version ?? 0]
													?.variables ?? [],
											),
										),
									)"
									:key="diffIndex"
									:class="{
										'tower-diff-removed': diff.removed,
										'tower-diff-added': diff.added,
									}"
									>{{ diff.value }}</span
								>
							</div>
							<template v-else>
								<div
									class="tw:text-start tw:self-center tw:min-w-0 tw:w-full tw:whitespace-pre-wrap"
								>
									{{
										getVariableFromConfiguration(
											variableName,
											config?.configuration?.[config.version ?? 0]?.variables ??
												[],
										)
									}}
								</div>
							</template>
						</template>
						<template
							v-else-if="!(dragStarted && draggedId === `${config.id}`)"
						>
							<div
								class="tw:self-center tw:min-w-0 tw:w-full tw:whitespace-pre-wrap"
							>
								{{
									getVariableFromConfiguration(
										variableName,
										config.configuration
											? (config.configuration[config.version ?? 0]?.variables ??
													[])
											: [],
									)
								}}
							</div>
						</template>
					</template>
				</q-card>
			</q-intersection>
		</template>
	</div>
</template>

<script lang="ts" setup>
import { ArchiveConfig } from 'components/basic/basics';
import { valueAsString } from 'components/constantVariables/constantVariable';
import {
	describe,
	diffStrings,
	filterVariables,
	getVariableFromConfiguration,
	passwordComparisonUnavailable,
	TABLE,
	tableWidth,
	variablesOf,
} from 'components/comparison/comparison';
import { computed, ref } from 'vue';

//====================================================
// Interface
//====================================================
interface CompareTable {
	variables?: Array<string>;
	configs?: Array<ArchiveConfig>;
	showDiff?: boolean;
	filter?: string;
	/** Readable column widths, scrolled sideways when wider than the window */
	scroll?: boolean;
	/** Headers with the letter and the path only: the summary has the rest */
	compact?: boolean;
}

//====================================================
// Props
//====================================================
const props = defineProps<CompareTable>();

// As History shows dates: in the user's language and time zone
const createdAt = (value?: string | Date) =>
	new Date(value ?? Date.now()).toLocaleString();

//====================================================
// Data
//====================================================
const draggedId = ref('-1');
const dragStarted = ref(false);
const contentRef = ref(null);

//====================================================
// Emits
//====================================================
const emit = defineEmits([
	'removeConfiguration',
	'versionChanged',
	'switchPlaces',
]);

//====================================================
// Computed
//====================================================
/**
 * A computed variable that filters a list of variables based on a given filter string and optional configuration.
 *
 * The filter is applied case-insensitively. If no filter is provided, the original list of variables is returned.
 * The filtering also supports checking against configuration-specific variables when a configuration is present.
 *
 * Dependency: This computed property depends on `props.filter`, `props.variables`, and optionally `props.configs` and their nested structures.
 *
 * @type {ComputedRef<Array<string>>} - A reactive reference that contains the filtered list of variables.
 */

const filteredVariables = computed(() =>
	filterVariables(props.variables, props.configs, props.filter),
);

// Readable widths: the names stay in sight when the table scrolls sideways
const columns = computed(() =>
	props.scroll
		? {
				gridTemplateColumns: `${TABLE.name}rem repeat(${
					(props.configs?.length ?? 0) * 2
				}, minmax(0, 1fr))`,
				width: `${tableWidth(props.configs?.length ?? 0)}rem`,
			}
		: undefined,
);

/**
 * A computed property that determines if the referenced content element has a vertical scroll.
 *
 * The computation checks:
 * - If the `contentRef` is defined and references a valid HTMLDivElement.
 * - If the `configs` property in `props` exists and has elements.
 * - It then evaluates whether the content's scroll height exceeds its client height,
 *   indicating the presence of vertical scrolling.
 *
 * Returns `true` if the content element has a vertical scroll, otherwise `false`.
 */
const hasScroll = computed(() => {
	if (contentRef.value && props.configs && props.configs.length > 0) {
		const div = contentRef.value as HTMLDivElement;
		return div.scrollHeight > div.clientHeight;
	}

	return false;
});

//====================================================
// Methods
//====================================================

/**
 * Retrieves the username associated with a given configuration.
 *
 * This function extracts the username from the `createdBy` field of the
 * supplied configuration object. If the `createdBy` field exists and
 * the type is 'ldap', it returns the `display` property; otherwise,
 * it returns the `username` property.
 *
 * If the configuration or `createdBy` field is not found, an empty
 * string is returned.
 *
 * @param {ArchiveConfig} config - The configuration object containing
 *                                 the necessary details to retrieve the
 *                                 username.
 * @returns {string} The extracted username or an empty string if not available.
 */
const getUsernameForConfig = (config: ArchiveConfig) => {
	if (config.configuration) {
		const createdBy = config?.configuration[config.version ?? 0]?.createdBy;
		if (createdBy) {
			return createdBy.type === 'ldap' ? createdBy.display : createdBy.username;
		}
	}

	return '';
};

/**
 * Removes a specified configuration by emitting an event.
 *
 * @param {string} configId - The unique identifier of the configuration to be removed.
 * @fires removeConfiguration - Signals the removal of a configuration.
 */
const removeConfiguration = (configId: string) => {
	emit('removeConfiguration', configId);
};

/**
 * Emits a 'versionChanged' event with the provided configuration ID and version.
 *
 * @param {string} configId - The unique identifier for the configuration whose version has changed.
 * @param {number} version - The updated version number of the configuration.
 */
const versionChanged = (configId: string, version: number) => {
	emit('versionChanged', {
		configId,
		version,
	});
};

/**
 * A callback function triggered when a drag operation starts.
 *
 * @param {DragEvent} data - The drag event containing information about the drag operation.
 */
const onDragStart = (data: DragEvent) => {
	dragStarted.value = true;
	draggedId.value = (data.target as any).id;
};

/**
 * Handles the drop event triggered during a drag-and-drop operation.
 *
 * This function is invoked when a draggable item is dropped onto a valid target.
 * It prevents the default behavior of the drop event, resets the drag state,
 * and emits an event to switch positions of the dragged and target elements.
 *
 * @param {DragEvent} data - The drag event containing information about the drop action.
 */
const onDrop = (data: DragEvent) => {
	dragStarted.value = false;
	data.preventDefault();

	emit('switchPlaces', {
		sourceId: draggedId.value,
		targetId: (data.target as any).id,
	});
};

/**
 * Determines whether a drop action is allowed during a drag-and-drop operation.
 * Prevents the default behavior if the target element's ID exists and is not
 * equal to the dragged element's ID.
 *
 * @param {DragEvent} data - The drag event object containing information about the drag-and-drop operation.
 */
const allowDrop = (data: DragEvent) => {
	if ((data.target as any).id && (data.target as any).id !== draggedId.value) {
		data.preventDefault();
	}
};
</script>

<style scoped>
.dropCover {
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	z-index: 2;
}
</style>
