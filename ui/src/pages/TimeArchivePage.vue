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
		<q-dialog v-model="dateDialog" no-backdrop-dismiss>
			<q-card class="tw:min-w-[20rem] tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Choose configuration date</div>
				</q-card-section>

				<q-card-section class="tw:grid tw:grid-cols-2 tw:gap-3">
					<div class="tw:flex tw:flex-col tw:gap-1.5">
						<span id="tower-archive-date" class="tower-search__label"
							>Date</span
						>
						<q-date
							v-model="dateToChoose"
							aria-labelledby="tower-archive-date"
							role="group"
							mask="YYYY-MM-DDTHH:mm:ss.SSSZ"
							flat
							color="secondary"
							text-color="primary"
							class="tw:border tw:border-line"
						/>
					</div>
					<div class="tw:flex tw:flex-col tw:gap-1.5">
						<span id="tower-archive-time" class="tower-search__label"
							>Time</span
						>
						<q-time
							v-model="dateToChoose"
							aria-labelledby="tower-archive-time"
							role="group"
							class="tw:border tw:border-line"
							mask="YYYY-MM-DDTHH:mm:ss.SSSZ"
							color="secondary"
							text-color="primary"
							with-seconds
							flat
						/>
					</div>
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup color="secondary" flat label="Cancel" />
					<q-btn
						v-close-popup
						color="secondary"
						flat
						label="Ok"
						@click="updateDate"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<h1>Time archive</h1>
		<p class="tower-page-description tw:flex-none">
			Compare up to four configurations as they were at a moment in time.
		</p>
		<base-toolbar
			class="tw:flex-none"
			context
			@update:baseModels="onBaseModelChange"
		>
			<template #footer>
				<div
					class="tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-1 tw:w-full"
				>
					<span class="tower-meta">
						<span class="tower-meta__version"
							>{{ archiveConfigs.length }} of 4</span
						>
						<span class="tower-meta__item">{{ comparisonHint }}</span>
					</span>
					<q-btn
						:disable="!canAdd"
						class="tower-btn-secondary tw:ml-auto"
						flat
						icon="sym_o_add"
						label="Add to comparison"
						@click="addArchiveConfig()"
					/>
				</div>
			</template>
		</base-toolbar>
		<section aria-label="Comparison" class="tower-data-card">
			<search-toolbar
				v-if="archiveConfigs.length > 0"
				v-model:filter="filter"
				v-model:showDiff="showDiff"
				:export-enabled="false"
				:import-enabled="false"
				:show-title="false"
				class="tower-data-card__header"
				filter-label="Filter variables"
				title="Time archive"
			></search-toolbar>
			<div v-if="archiveConfigs.length > 0" class="tower-data-card__scroll">
				<compare-table
					:configs="archiveConfigs"
					:filter="filter"
					:showDiff="showDiff"
					:variables="currentVariables as string[]"
					@removeConfiguration="removeConfiguration"
					@switchPlaces="switchPlaces"
				>
					<template v-slot:header="config">
						<div
							class="tw:grow tw:flex tw:justify-center tw:items-center tw:min-h-14"
						>
							<div>
								<div>
									{{ config.path }}
								</div>
								<div
									class="tw:text-accent tw:cursor-pointer tw:underline tw:text-xs"
									role="button"
									tabindex="0"
									@click="showDateDialog(config)"
									@keyup.enter="showDateDialog(config)"
								>
									{{ config.effectiveDate?.toLocaleString() }}
								</div>
							</div>
							<div class="tw:self-center tw:flex tw:ml-3">
								<q-btn
									aria-label="Remove from comparison"
									flat
									icon="sym_o_close"
									padding="xs"
									@click="removeConfiguration(config.id)"
								/>
							</div>
						</div>
					</template>
				</compare-table>
			</div>
			<empty-state
				v-else
				icon="sym_o_compare_arrows"
				text="Choose a value for every level above and add its configuration, then pick the date and time to see it as it was."
				title="Nothing to compare yet"
			/>
		</section>
	</div>
</template>

<script lang="ts" setup>
import BaseToolbar from 'components/bases/baseToolbar.vue';
import EmptyState from 'components/basic/emptyState.vue';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import { computed, Ref, ref } from 'vue';
import { basesStore } from 'stores/bases';
import SearchToolbar from 'components/configuration/searchToolbar.vue';
import { towerAxios } from 'boot/axios';
import CompareTable from 'components/basic/compareTable.vue';
import { ArchiveConfig, SwitchPlacesEvent } from 'components/basic/basics';
import { date, useQuasar } from 'quasar';

//====================================================
// Const
//====================================================
const baseSt = basesStore();
const $q = useQuasar();

//====================================================
// Data
//====================================================
const currentBaseModels: Ref<Array<ConfigurationModel>> = ref([]);

const archiveConfigs: Ref<Array<ArchiveConfig>> = ref([]);

const filter = ref('');
const showDiff = ref(true);

const dateDialog = ref(false);
const dateToChoose = ref('');
const configId = ref('');

//====================================================
// Methods
//====================================================
/**
 * onBaseModelChange
 * @param value
 */
const onBaseModelChange = (value: Array<ConfigurationModel>) => {
	const tempValue: Array<ConfigurationModel> = [];
	for (const model of value) {
		if (typeof model === 'object') {
			tempValue.push(model);
		}
	}
	currentBaseModels.value = tempValue;
};

/**
 * addArchiveConfig
 */
const addArchiveConfig = async (date?: Date, place?: number) => {
	if (basesCount.value !== Object.keys(baseModelComputed.value).length) {
		return;
	}

	const filter: any = {
		where: {},
	};

	allBases.value.forEach((el) => {
		filter.where[el.name] = { $eq: null };
	});

	let pathArray: Array<string> = [];

	currentBaseModels.value.forEach((el) => {
		if (el && el.name !== '__NONE__') {
			filter.where[el.base] = el.name;
			pathArray.push(el.name);
		}
	});

	// The column is followed by its id: the index can change while it loads
	let id: string;
	if (place === undefined) {
		id = Math.random().toString();
		archiveConfigs.value.push({
			id,
			loading: true,
			path: pathArray.join(' / '),
		});
	} else {
		const existing = archiveConfigs.value[place];
		if (!existing) {
			return;
		}
		id = existing.id;
		existing.loading = true;
	}

	const column = () => archiveConfigs.value.find((el) => el.id === id);
	const removeColumn = () => {
		const index = archiveConfigs.value.findIndex((el) => el.id === id);
		if (index >= 0) {
			archiveConfigs.value.splice(index, 1);
		}
	};

	date = date ? date : new Date();

	try {
		const response = await towerAxios.get(
			`configurations/findByDate?filter=${JSON.stringify(
				filter.where,
				null,
				'',
			)}&date=${date.toISOString()}`,
		);

		const current = column();
		if (!current) {
			return;
		}

		if (response.status === 200 && response.data?.effectiveDate) {
			current.configuration = [response.data];
			current.version = 0;
			current.effectiveDate = date;
			current.loading = false;
		} else {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: "Configuration didn't exist at that time",
			});

			// A new column goes; one that was already shown keeps its date
			if (!current.effectiveDate) {
				removeColumn();
			} else {
				current.loading = false;
			}
		}
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error collecting configuration data',
		});

		const current = column();
		if (current?.effectiveDate) {
			current.loading = false;
		} else {
			removeColumn();
		}
	}
};

/**
 * removeConfiguration
 */
const removeConfiguration = (configId: string) => {
	archiveConfigs.value = archiveConfigs.value.filter((el) => {
		return el.id !== configId;
	});
};

/**
 * switchPlaces
 * @param data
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

/**
 * showDateDialog
 */
const showDateDialog = (config: ArchiveConfig) => {
	const tempDate = config.effectiveDate ? config.effectiveDate : new Date();

	dateToChoose.value = date.formatDate(tempDate, 'YYYY-MM-DDTHH:mm:ss.SSSZ');

	configId.value = config.id;
	dateDialog.value = true;
};

/**
 * updateDate
 */
const updateDate = () => {
	const index = archiveConfigs.value.findIndex((el) => {
		return el.id === configId.value;
	});

	if (index >= 0) {
		addArchiveConfig(new Date(dateToChoose.value), index);
	}
};

//====================================================
// Computed
//====================================================
/**
 * baseModelComputed
 */
const baseModelComputed = computed(() => {
	if (!currentBaseModels.value) {
		return {};
	}

	const baseModel: any = {};

	currentBaseModels.value.forEach((el) => {
		if (el?.base) {
			baseModel[el.base] = el.name;
		}
	});

	return baseModel;
});

// Whether the values chosen can be added, and what to do otherwise
const canAdd = computed(() => {
	return (
		basesCount.value === Object.keys(baseModelComputed.value).length &&
		archiveConfigs.value.length < 4
	);
});

const comparisonHint = computed(() => {
	if (archiveConfigs.value.length >= 4) {
		return 'The comparison is full; remove a configuration to add another';
	}

	if (basesCount.value !== Object.keys(baseModelComputed.value).length) {
		return 'Choose a value for every level to add its configuration';
	}

	return 'Ready to add';
});

/**
 * basesCount
 */
const basesCount = computed(() => {
	if (currentBaseModels.value[0]) {
		const baseModel = currentBaseModels.value[0] as ConfigurationModel;
		if (baseModel.options.templateEnabled) {
			const all: Array<Base> = [];
			for (let i = 0; i < baseSt.getBases.length; i++) {
				if (baseModel.template && baseModel.template[i]) {
					all.push(baseSt.getBases[i]);
				}
			}

			return all.length;
		}
	}

	return baseSt.getBases.length;
});

/**
 * allBases
 */
const allBases = computed(() => baseSt.getBases);

/**
 * currentVariables
 */
const currentVariables = computed(() => {
	const all = new Set();
	archiveConfigs.value.forEach((el) => {
		if (el.configuration && el.configuration[0].variables) {
			el.configuration[0].variables.forEach((variable) => {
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
