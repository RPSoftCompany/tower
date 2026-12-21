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
		<h1>Archive</h1>
		<p class="tower-page-description tw:flex-none">
			Compare saved versions of up to four configurations, side by side.
		</p>
		<comparison-workspace
			:configs="archiveConfigs"
			:variables="currentVariables as string[]"
			empty-text="Select configurations to compare their saved versions: up to four, each at the version you choose."
			title="Archive"
			@add="addArchiveConfig"
			@remove-configuration="removeConfiguration"
			@switch-places="switchPlaces"
			@version-changed="versionChanged"
		>
			<!-- The version of a configuration, in the summary of a narrow window -->
			<template #when="config">
				<div class="tower-comparison-when">
					<q-btn
						:aria-label="`Previous version of ${config.path}`"
						:disable="!config.version"
						flat
						icon="sym_o_chevron_left"
						padding="xs"
						@click="changeVersion(config, -1)"
					/>
					<span class="tower-comparison-when__text"
						>Version #{{ versionOf(config).number }}</span
					>
					<q-btn
						:aria-label="`Next version of ${config.path}`"
						:disable="
							config.version === undefined ||
							!config.configuration ||
							config.version >= config.configuration.length - 1
						"
						flat
						icon="sym_o_chevron_right"
						padding="xs"
						@click="changeVersion(config, 1)"
					/>
				</div>
				<div class="tower-comparison-when__meta">
					{{ versionOf(config).created
					}}<template v-if="versionOf(config).by">
						· {{ versionOf(config).by }}</template
					>
				</div>
				<div
					v-if="versionOf(config).comment"
					class="tower-comparison-when__comment"
				>
					{{ versionOf(config).comment }}
				</div>
			</template>
		</comparison-workspace>
	</div>
</template>

<script lang="ts" setup>
import { ComparisonPath } from 'components/navigator/comparisonNavigator.vue';
import ComparisonWorkspace from 'components/comparison/comparisonWorkspace.vue';
import { nextReference, versionOf } from 'components/comparison/comparison';
import { computed, Ref, ref } from 'vue';
import { towerAxios } from 'boot/axios';
import {
	ArchiveConfig,
	SwitchPlacesEvent,
	VersionChangeEvent,
} from 'components/basic/basics';
import { valueExists } from 'components/constantVariables/constantVariable';
import { useQuasar } from 'quasar';
import { Configuration } from 'components/configuration/configuration';

//====================================================
// Const
//====================================================
const $q = useQuasar();

//====================================================
// Data
//====================================================
const archiveConfigs: Ref<Array<ArchiveConfig>> = ref([]);

//====================================================
// Methods
//====================================================
/**
 * Adds the configuration selected to the comparison, with its last versions
 * (20 at first). The entry keeps which configuration it is, so the selection
 * can change afterwards.
 */
const addArchiveConfig = async (selected: ComparisonPath) => {
	const rowsLimit = 20;

	const filter: any = {
		order: 'version DESC',
		include: ['member'],
		where: selected.where,
		limit: rowsLimit,
	};

	archiveConfigs.value.push({
		id: Math.random().toString(),
		loading: true,
		path: selected.text,
		reference: nextReference(archiveConfigs.value) as string,
		where: selected.where,
	});

	const place = archiveConfigs.value.length - 1;

	try {
		const response = await towerAxios.get(
			`configurations?filter=${JSON.stringify(filter, null, '')}`,
		);

		if (response.status === 200 && response.data.length > 0) {
			const length = response.data.length;
			const reverse = response.data.reverse();
			const version = reverse[length - 1].version;
			let config = reverse;

			if (version > rowsLimit) {
				config = [
					...[...Array(version - rowsLimit).keys()].map(() => {
						return {} as Configuration;
					}),
					...reverse,
				];
			}

			if (archiveConfigs.value[place]) {
				archiveConfigs.value[place].configuration = config;
				archiveConfigs.value[place].version = version - 1;
				archiveConfigs.value[place].loading = false;
				archiveConfigs.value[place].comment =
					response.data[response.data.length - 1].comment;
			}
		} else {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: "Configuration doesn't exist",
			});

			archiveConfigs.value.splice(place, 1);
		}
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error collecting configuration data',
		});

		archiveConfigs.value.splice(place, 1);
	}
};

/**
 * Removes a configuration from the archive based on the provided configuration ID.
 *
 * This function filters the `archiveConfigs` array by removing the entry
 * that matches the given configuration ID. The `configId` is converted to
 * a string before comparison to ensure type consistency during the filtering process.
 *
 * @param {number} configId - The unique identifier of the configuration to remove.
 */
/** The previous or the next version of a configuration, from the summary */
const changeVersion = (config: ArchiveConfig, step: number) =>
	versionChanged({
		configId: config.id as unknown as number,
		version: (config.version ?? 0) + step,
		comment: '',
	});

const removeConfiguration = (configId: number | string) => {
	archiveConfigs.value = archiveConfigs.value.filter((el) => {
		return el.id !== configId.toString();
	});
};

/**
 * Handles the version change for archive configurations.
 *
 * Updates the corresponding archive configuration when a version change occurs.
 * Ensures that the configuration version and comment are updated if the new version is valid.
 * If the effective date for the new version is unavailable, additional configuration data is fetched,
 * and the configuration is updated based on the fetched data.
 * Provides user notifications if configuration data is missing or fetching data fails.
 *
 * @param {VersionChangeEvent} data - The event data containing details about the version change,
 * including the configId, version, and any additional comments.
 */
const versionChanged = async (data: VersionChangeEvent) => {
	const configIndex = archiveConfigs.value.findIndex((el) => {
		return el.id === data.configId.toString();
	});

	if (configIndex >= 0) {
		const config = archiveConfigs.value[configIndex]?.configuration;
		if (config && config[data.version]?.effectiveDate) {
			if (archiveConfigs.value[configIndex]) {
				archiveConfigs.value[configIndex].version = data.version;
				archiveConfigs.value[configIndex].comment = data.comment;
			}
		} else if (archiveConfigs.value[configIndex]) {
			archiveConfigs.value[configIndex].loading = true;

			const filter: any = {
				include: ['member'],
				// The entry's own configuration, not what is selected now
				where: {
					...archiveConfigs.value[configIndex].where,
					version: data.version + 1,
				},
			};

			try {
				const response = await towerAxios.get(
					`configurations?filter=${JSON.stringify(filter, null, '')}`,
				);

				if (response.status === 200 && response.data.length > 0) {
					if (archiveConfigs.value[configIndex].configuration !== undefined) {
						archiveConfigs.value[configIndex].configuration[data.version] =
							response.data[0];
					}
					archiveConfigs.value[configIndex].version = data.version;
					archiveConfigs.value[configIndex].loading = false;
					archiveConfigs.value[configIndex].comment = response.data[0].comment;
				} else {
					$q.notify({
						color: 'negative',
						position: 'top',
						icon: 'sym_o_error',
						message: "Configuration doesn't exist",
					});
				}
			} catch (e) {
				$q.notify({
					color: 'negative',
					position: 'top',
					icon: 'sym_o_error',
					message: 'Error collecting configuration data',
				});
			}
		}
	}
};

/**
 * Function to switch the positions of configurations in the `archiveConfigs` array
 * based on the source and target IDs provided in the `SwitchPlacesEvent`.
 *
 * @param {SwitchPlacesEvent} data - An object containing the source ID and target ID
 *                                    used to identify the configurations to be moved
 *                                    and rearranged in the `archiveConfigs` array.
 *
 * Description:
 * - Finds the configuration corresponding to the `sourceId` in the `archiveConfigs` array.
 * - If found, removes the configuration from its current position.
 * - Finds the index of the configuration corresponding to the `targetId`.
 * - Inserts the removed configuration at the position corresponding to the `targetId`.
 */
const switchPlaces = (data: SwitchPlacesEvent) => {
	const sourceConfig = archiveConfigs.value.find((el) => {
		return `${el.id}` === data.sourceId;
	});

	if (sourceConfig) {
		const targetIndex = archiveConfigs.value.findIndex((el) => {
			return `${el.id}` === data.targetId;
		});

		if (targetIndex >= 0) {
			archiveConfigs.value = archiveConfigs.value.filter((el) => {
				return `${el.id}` !== data.sourceId;
			});

			archiveConfigs.value.splice(targetIndex, 0, sourceConfig);
		}
	}
};
//====================================================
// Computed
//====================================================
/**
 * A computed variable that generates a sorted array of unique variable names
 * extracted from the `archiveConfigs` data structure based on specific conditions.
 *
 * The `currentVariables` function iterates through the `archiveConfigs` array
 * and checks each configuration object for a valid `version`, and associated variables.
 * If the conditions are met, the variable names are collected into a `Set` to ensure uniqueness.
 * The unique names are then converted into an array and sorted alphabetically,
 * with case-insensitive comparison.
 *
 * This computed property dynamically updates whenever the `archiveConfigs` reactive
 * dependency changes.
 *
 * @type {import('vue').ComputedRef<string[]>}
 */
const currentVariables = computed(() => {
	const all = new Set();

	archiveConfigs.value.forEach((el) => {
		if (
			valueExists(el.version) &&
			el.configuration &&
			el.configuration[el.version as number] &&
			el.configuration[el.version as number]?.variables
		) {
			el.configuration[el.version as number]?.variables.forEach((variable) => {
				all.add(variable.name);
			});
		}
	});

	return Array.from(all).sort((a, b) =>
		(a as string).localeCompare(b as string, undefined, {
			sensitivity: 'base',
		}),
	);
});
</script>

<style scoped></style>
