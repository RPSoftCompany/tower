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
	<div class="tower-search-toolbar">
		<q-dialog v-model="showImportDialog" persistent>
			<q-card class="tw:min-w-[30%]">
				<q-card-section>
					<div class="text-h6">Import {{ title.toLowerCase() }}</div>
				</q-card-section>

				<q-card-section>
					<q-file
						v-model="importDetails.inputFile"
						:loading="loadingFile"
						accept=".json"
						color="secondary"
						dense
						label="Source file name"
						@rejected="onRejected"
					>
						<template #prepend>
							<q-icon name="sym_o_attach_file" />
						</template>
					</q-file>
				</q-card-section>

				<q-card-actions align="right">
					<q-btn
						v-close-popup
						color="secondary"
						flat
						label="Cancel"
						@click="closeImportDialog(false)"
					/>
					<q-btn
						v-close-popup
						:disable="!importDetails.inputFile || loadingFile"
						color="secondary"
						flat
						label="Import"
						@click="closeImportDialog(true)"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<h2
			v-if="showTitle"
			class="tw:text-base tw:font-semibold tw:mb-2 fullWordWrap"
		>
			{{ title }}
		</h2>
		<div class="tower-search-toolbar__row tw:flex tw:flex-wrap tw:items-center tw:gap-2">
			<search-field
				v-model="localFilter"
				:debounce="300"
				class="tower-search-toolbar__filter"
				:label="filterLabel"
				inline
			/>
			<tower-toggle-icon
				v-if="showDiffEnabled"
				v-model:toggled="localDiff"
				class="tower-search-toolbar__diff"
				aria-label="Show differences"
				icon="sym_o_difference"
				size="1.25rem"
			>
				<q-tooltip :delay="300">Show differences</q-tooltip>
			</tower-toggle-icon>
			<slot name="afterFilter"></slot>
			<!-- Actions on everything shown, kept together at the end -->
			<div class="tower-search-toolbar__actions tw:flex tw:items-center tw:gap-2 tw:ml-auto">
				<slot name="beforeImport"></slot>
				<q-btn
					v-if="exportEnabled || importEnabled"
					aria-label="More actions"
					flat
					icon="sym_o_more_horiz"
					padding="xs"
				>
					<q-tooltip :delay="500">More actions</q-tooltip>
					<q-menu anchor="bottom right" self="top right">
						<q-list class="tw:min-w-44" dense role="menu">
							<q-item
								v-if="exportEnabled"
								v-close-popup
								clickable
								role="menuitem"
								@click="emits('exportClicked')"
							>
								<q-item-section avatar class="tw:min-w-0 tw:pr-2">
									<q-icon name="sym_o_download" />
								</q-item-section>
								<q-item-section>Export to a file</q-item-section>
							</q-item>
							<q-item
								v-if="exportWithPasswordsEnabled"
								v-close-popup
								clickable
								role="menuitem"
								@click="emits('exportWithPasswordsClicked')"
							>
								<q-item-section avatar class="tw:min-w-0 tw:pr-2">
									<q-icon name="sym_o_key" />
								</q-item-section>
								<q-item-section>Export with passwords…</q-item-section>
							</q-item>
							<q-item
								v-if="importEnabled"
								v-close-popup
								clickable
								role="menuitem"
								@click="showImportDialog = true"
							>
								<q-item-section avatar class="tw:min-w-0 tw:pr-2">
									<q-icon name="sym_o_upload" />
								</q-item-section>
								<q-item-section>Import from a file</q-item-section>
							</q-item>
						</q-list>
					</q-menu>
				</q-btn>
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import SearchField from 'components/basic/searchField.vue';
import { computed, Ref, ref, watch } from 'vue';
import { Import } from 'components/models';
import { useQuasar } from 'quasar';
import TowerToggleIcon from 'components/basic/towerToggleIcon.vue';

//====================================================
// Const
//====================================================
const $q = useQuasar();

//====================================================
// Props
//====================================================
const props = withDefaults(
	defineProps<{
		title: string;
		filter: string | null;
		showDiff?: boolean;
		importEnabled?: boolean;
		exportEnabled?: boolean;
		// The saved version can be exported with its passwords
		exportWithPasswordsEnabled?: boolean;
		showDiffEnabled?: boolean;
		showTitle?: boolean;
		filterLabel?: string;
	}>(),
	{
		filterLabel: 'Filter',
		title: '',
		filter: '',
		showDiff: true,
		importEnabled: false,
		exportEnabled: false,
		showDiffEnabled: true,
		showTitle: true,
	},
);
//====================================================
// Emits
//====================================================
const emits = defineEmits([
	'update:filter',
	'update:showDiff',
	'importClicked',
	'exportClicked',
	'exportWithPasswordsClicked',
]);

//====================================================
// Data
//====================================================
const importDetails: Ref<Import> = ref({
	inputFile: null,
});
const showImportDialog = ref(false);
const loadingFile = ref(false);

//====================================================
// Computed
//====================================================
/**
 * Two-way computed property for the filter value.
 * Gets the value from props and emits an update event when set.
 * Used to manage the text filter input for searching/filtering items.
 */
const localFilter = computed({
	get: () => props.filter,
	set: (value) => emits('update:filter', value),
});

/**
 * Two-way computed property for the diff display toggle.
 * Gets the value from props and emits an update event when set.
 * Controls whether differences are shown in the component.
 */
const localDiff = computed({
	get: () => props.showDiff,
	set: (value) => emits('update:showDiff', value),
});
//====================================================
// Methods
//====================================================
/**
 * Handles file upload rejection events.
 * Displays a notification when an uploaded file fails validation checks,
 * such as incorrect file type or size.
 */
const onRejected = () => {
	$q.notify({
		type: 'negative',
		message: 'Uploaded file did not pass validation constraints',
	});
};

/**
 * Closes the import dialog and handles the import action if needed.
 * When emit is true, sends the import file details to the parent component.
 * Resets the import form state after dialog is closed.
 *
 * @param emit - Boolean flag indicating whether to emit the import event
 */
const closeImportDialog = (emit: boolean) => {
	if (emit) {
		const details: Import = {
			inputFile: importDetails.value.inputFile,
			fileData: importDetails.value.fileData,
		};
		emits('importClicked', details);
	}

	importDetails.value.inputFile = null;
	importDetails.value.fileData = undefined;
};

/**
 * Reads and processes the selected import file.
 * Sets the loading state while file is being read.
 * Handles successful file reading by storing the file content.
 * Handles file reading errors with appropriate error notifications.
 * Uses FileReader API to read the file as text.
 */
const uploadFileData = () => {
	loadingFile.value = true;

	const reader = new FileReader();

	reader.addEventListener(
		'load',
		() => {
			importDetails.value.fileData = reader.result as string;
			loadingFile.value = false;
		},
		false,
	);

	reader.addEventListener(
		'error',
		() => {
			loadingFile.value = false;
			$q.notify({
				type: 'negative',
				message: 'Error reading input file',
			});
		},
		false,
	);

	reader.readAsText(importDetails.value.inputFile as Blob);
};

//====================================================
// Watch
//====================================================
watch(
	() => importDetails.value.inputFile,
	(current) => {
		if (current) {
			uploadFileData();
		}
	},
);
</script>

<style scoped></style>
