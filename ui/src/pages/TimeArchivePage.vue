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
		<comparison-navigator
			:count="archiveConfigs.length"
			class="tw:flex-none"
			@add="addArchiveConfig($event)"
		/>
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
				text="Select configurations to compare them as they were at a date and time you choose: up to four."
				title="No configurations selected"
			/>
		</section>
	</div>
</template>

<script lang="ts" setup>
import ComparisonNavigator, {
	ComparisonPath,
} from 'components/navigator/comparisonNavigator.vue';
import EmptyState from 'components/basic/emptyState.vue';
import { computed, Ref, ref } from 'vue';
import SearchToolbar from 'components/configuration/searchToolbar.vue';
import { towerAxios } from 'boot/axios';
import CompareTable from 'components/basic/compareTable.vue';
import { ArchiveConfig, SwitchPlacesEvent } from 'components/basic/basics';
import { date, useQuasar } from 'quasar';

//====================================================
// Const
//====================================================
const $q = useQuasar();

//====================================================
// Data
//====================================================
const archiveConfigs: Ref<Array<ArchiveConfig>> = ref([]);

const filter = ref('');
const showDiff = ref(true);

const dateDialog = ref(false);
const dateToChoose = ref('');
const configId = ref('');

//====================================================
// Methods
//====================================================
const addArchiveConfig = async (
	selected: ComparisonPath | null,
	date?: Date,
	place?: number,
) => {
	// The column is followed by its id: the index can change while it loads.
	// A column keeps which configuration it is, whatever is selected later
	let id: string;
	let where: Record<string, unknown>;
	if (place === undefined) {
		if (!selected) {
			return;
		}
		id = Math.random().toString();
		where = selected.where;
		archiveConfigs.value.push({
			id,
			loading: true,
			path: selected.text,
			where,
		});
	} else {
		const existing = archiveConfigs.value[place];
		if (!existing?.where) {
			return;
		}
		id = existing.id;
		where = existing.where;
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
				where,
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
		addArchiveConfig(null, new Date(dateToChoose.value), index);
	}
};

//====================================================
// Computed
//====================================================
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
