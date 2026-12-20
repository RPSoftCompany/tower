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
	<div class="tower-hierarchy-page">
		<!-- A saved base model is deleted only when the hierarchy is saved -->
		<q-dialog v-model="deleteDialog">
			<q-card class="tw:w-130 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Delete base model?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-3">
					<div>
						You are about to delete the
						<strong>{{ deleteItem?.name }}</strong> base model (level
						{{ deleteLevel }}). It is deleted when you save the hierarchy.
					</div>
					<div class="tower-inline-warning" role="note">
						<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
						<ul class="tw:flex tw:flex-col tw:gap-1">
							<li>
								Its values are not deleted, but Tower no longer shows them.
							</li>
							<li>
								Configurations saved with {{ deleteItem?.name }} can no longer
								be chosen by it, so they may become inaccessible.
							</li>
						</ul>
					</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						class="tower-btn-destructive"
						flat
						label="Delete base model"
						@click="confirmDelete"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<!-- Deleting or reordering saved levels is reviewed before saving -->
		<q-dialog v-model="reviewDialog">
			<q-card class="tw:w-150 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Save the hierarchy?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-3">
					<div class="tower-hierarchy-compare">
						<div>
							<div class="tower-hierarchy-compare__title">Previous</div>
							<ol>
								<li
									v-for="base of savedBases"
									:key="base._id"
									:class="{
										'tower-hierarchy-compare--removed': removedIds.has(
											base._id ?? '',
										),
									}"
								>
									{{ base.name }}
									<span v-if="removedIds.has(base._id ?? '')"> · deleted</span>
								</li>
							</ol>
						</div>
						<div>
							<div class="tower-hierarchy-compare__title">Updated</div>
							<ol>
								<li
									v-for="item of draft"
									:key="item.key"
									:class="{
										'tower-hierarchy-compare--changed':
											!item._id || moved.has(item.key),
									}"
								>
									{{ item.name }}
									<span v-if="!item._id"> · new</span>
									<span v-else-if="moved.has(item.key)"> · moved</span>
								</li>
							</ol>
						</div>
					</div>
					<div class="tw:text-secondary">
						Constant variables are inherited along this order, so changing it
						changes which constants apply to which configurations.
					</div>
					<section
						v-if="impact.length > 0"
						aria-labelledby="tower-hierarchy-impact-title"
						class="tower-hierarchy-impact"
					>
						<div
							id="tower-hierarchy-impact-title"
							class="tower-hierarchy-impact__title"
						>
							<q-icon aria-hidden="true" name="sym_o_warning" size="1.125rem" />
							Effect on connections
						</div>
						<ul>
							<li v-for="line of impact" :key="line">{{ line }}</li>
						</ul>
					</section>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						class="tw:bg-action"
						flat
						label="Save changes"
						@click="saveBases(true)"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<q-dialog v-model="chooseIconDialog" persistent>
			<q-card class="tw:w-240 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">
						Choose an icon for {{ draft[chooseIconIndex]?.name }}
					</div>
				</q-card-section>

				<q-card-section>
					<q-input
						v-model="chooseIconFilter"
						:debounce="300"
						dense
						label="Filter icons"
						outlined
					/>
				</q-card-section>

				<q-card-section
					class="tw:gap-3 tw:grid tw:grid-cols-6 tw:h-[60vh] tw:content-start tw:overflow-auto tw:justify-items-center"
					v-if="filteredIcons.length > 0"
				>
					<button
						v-for="icon of filteredIcons"
						:key="icon"
						:aria-pressed="chosenIcon === icon"
						:class="{ 'tower-icon-choice--active': chosenIcon === icon }"
						class="tower-icon-choice"
						type="button"
						@click="chosenIcon = icon"
					>
						<q-icon
							:name="`sym_o_${icon}`"
							aria-hidden="true"
							class="light"
							size="2.5rem"
						/>
						<span>{{ icon.replaceAll('_', ' ') }}</span>
					</button>
				</q-card-section>
				<q-card-section v-else class="tw:h-[60vh] tw:text-secondary">
					No icons match your filter.
				</q-card-section>

				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						:disable="!chosenIcon"
						class="tw:bg-action"
						flat
						label="Use icon"
						@click="updateIcon"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<section aria-labelledby="tower-hierarchy-title" class="tower-hierarchy">
			<header class="tower-hierarchy__header">
				<div class="tw:flex-1 tw:min-w-0">
					<h2 id="tower-hierarchy-title" class="tower-hierarchy__title">
						Base models
					</h2>
					<div class="tower-hierarchy__count">{{ levelText }}</div>
				</div>
				<q-btn
					v-if="!creating"
					class="tw:bg-action"
					flat
					icon="sym_o_add"
					label="Add base model"
					no-caps
					@click="openCreate"
				/>
			</header>
			<p class="tower-hierarchy__description">
				Define the hierarchy used to organize configurations. Drag base models,
				or use the arrows, to change their order.
			</p>

			<!-- A new base model -->
			<form
				v-if="creating"
				aria-labelledby="tower-new-base-title"
				class="tower-hierarchy__create"
				@submit.prevent="addBaseModel"
			>
				<div id="tower-new-base-title" class="tw:font-medium">
					New base model
				</div>
				<div class="tw:flex tw:flex-wrap tw:items-start tw:gap-2">
					<q-input
						aria-required="true"
						ref="nameInput"
						v-model="newName"
						:error="!!nameError"
						:error-message="nameError"
						autofocus
						class="tw:flex-1 tw:min-w-60"
						dense
						label="Name"
						outlined
						@keydown.esc="closeCreate"
					/>
					<q-btn flat label="Cancel" no-caps @click="closeCreate" />
					<q-btn
						:disable="!newName || !!nameError"
						class="tw:bg-action"
						flat
						label="Add base model"
						no-caps
						type="submit"
					/>
				</div>
				<div class="tw:text-secondary tw:text-xs">
					It is added at the end of the hierarchy, with an icon you can change.
				</div>
			</form>

			<empty-state
				v-if="draft.length === 0 && removedItems.length === 0"
				icon="sym_o_account_tree"
				text="Base models define the hierarchy used to organize configurations, such as Project and Environment."
				title="No base models yet."
			/>
			<div v-else-if="draft.length > 0" class="tower-hierarchy__table">
				<div aria-hidden="true" class="tower-hierarchy__head">
					<span />
					<span>Level</span>
					<span>Base model</span>
					<span>Changes</span>
					<span />
				</div>
				<ol
					aria-label="Base models, in hierarchy order"
					class="tower-hierarchy__list"
				>
					<li
						v-for="(item, index) of draft"
						:key="item.key"
						:class="{
							'tower-hierarchy-row--changed': changesOf(item).length > 0,
							'tower-hierarchy-row--dragging': dragKey === item.key,
							'tower-hierarchy-row--drop-before': dropIndex === index,
							'tower-hierarchy-row--drop-after':
								dropIndex === draft.length && index === draft.length - 1,
						}"
						:data-key="item.key"
						class="tower-hierarchy-row"
						@dragover.prevent="dragOver($event, index)"
						@drop.prevent="drop"
					>
						<span
							:aria-label="`Drag ${item.name}`"
							class="tower-hierarchy-row__handle"
							draggable="true"
							@dragend="dragEnd"
							@dragstart="dragStart($event, item.key)"
						>
							<q-icon name="sym_o_drag_indicator" size="1.125rem" />
						</span>
						<span class="tower-hierarchy-row__level">{{
							String(index + 1).padStart(2, '0')
						}}</span>
						<span class="tower-hierarchy-row__name">
							<q-btn
								:aria-label="`Change the icon of ${item.name}`"
								:icon="item.icon || 'sym_o_domain'"
								flat
								padding="xs"
								@click="showChooseIconDialog(index)"
							>
								<q-tooltip>Change icon</q-tooltip>
							</q-btn>
							<span :title="item.name" class="tw:truncate">{{
								item.name
							}}</span>
						</span>
						<span class="tower-hierarchy-row__changes">
							<span
								v-for="change of changesOf(item)"
								:key="change"
								class="tower-pending"
								>{{ change }}</span
							>
						</span>
						<span class="tower-hierarchy-row__actions">
							<q-btn
								:aria-label="`Move ${item.name} up`"
								:disable="index === 0"
								class="tower-btn-secondary"
								data-move="up"
								flat
								icon="sym_o_arrow_upward"
								padding="xs"
								@click="move(index, -1, 'up')"
							/>
							<q-btn
								:aria-label="`Move ${item.name} down`"
								:disable="index === draft.length - 1"
								class="tower-btn-secondary"
								data-move="down"
								flat
								icon="sym_o_arrow_downward"
								padding="xs"
								@click="move(index, 1, 'down')"
							/>
							<q-btn
								:aria-label="
									item._id
										? `Delete ${item.name} base model`
										: `Remove unsaved ${item.name} base model`
								"
								class="tower-hierarchy-row__delete"
								flat
								icon="sym_o_delete"
								padding="xs"
								@click="askDelete(item)"
							/>
						</span>
					</li>
				</ol>
			</div>

			<!-- Saved base models that are deleted when the hierarchy is saved -->
			<div v-if="removedItems.length > 0" class="tower-hierarchy__removed">
				<div class="tower-hierarchy__removed-title">Deleted when you save</div>
				<ul>
					<li v-for="item of removedItems" :key="item.key">
						<q-icon :name="item.icon || 'sym_o_domain'" size="1rem" />
						<span class="tower-hierarchy__removed-name">{{ item.name }}</span>
						<q-btn
							:aria-label="`Keep ${item.name}`"
							class="tower-btn-secondary"
							flat
							label="Undo"
							no-caps
							padding="xs sm"
							@click="undoDelete(item)"
						/>
					</li>
				</ul>
			</div>

			<div class="tower-hierarchy__info">
				<q-icon aria-hidden="true" name="sym_o_info" size="1rem" />
				<span
					>Constant variables are inherited along this order: changing it
					changes which constants apply to which configurations. Changes apply
					when you save.</span
				>
			</div>
			<div aria-live="polite" class="tw:sr-only">{{ announcement }}</div>
		</section>

		<save-panel
			v-if="changeCount > 0 || saving"
			:change-count="changeCount"
			:loading="saving"
			:save-enabled="changeCount > 0"
			class="tower-hierarchy__save"
			discardable
			@discard="discardChanges"
			@save-clicked="saveBases(false)"
		/>
	</div>
</template>

<script lang="ts" setup>
import { basesStore } from 'stores/bases';
import * as icons from 'components/fonts/icons';
import { computed, nextTick, onMounted, Ref, ref, watch } from 'vue';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import { Base } from 'components/bases/base';
import { towerAxios } from 'boot/axios';
import { AxiosError } from 'axios';
import { QInput, useQuasar } from 'quasar';
import { navigationStore } from 'stores/navigation';
import { moveItem, movedKeys } from 'pages/settings/types/hierarchy';
import { baseImpact } from 'pages/settings/types/baseImpact';

//====================================================
// Const
//====================================================
const basesSt = basesStore();
const $q = useQuasar();
const navigationSt = navigationStore();

// A base model being edited: saved ones are known by their id
interface DraftBase {
	key: string;
	_id?: string;
	name: string;
	icon?: string;
}

//====================================================
// Data
//====================================================
const draft: Ref<Array<DraftBase>> = ref([]);
// Saved base models staged for deletion
const removedItems: Ref<Array<DraftBase & { level: number }>> = ref([]);
let newKey = 0;

const creating = ref(false);
const newName = ref('');
const nameInput: Ref<QInput | null> = ref(null);

const dragKey = ref('');
const dropIndex: Ref<number | null> = ref(null);

const chooseIconDialog = ref(false);
const chooseIconIndex = ref(-1);
const chooseIconFilter = ref('');
const chosenIcon = ref('');

const deleteDialog = ref(false);
const deleteItem: Ref<DraftBase | null> = ref(null);
const reviewDialog = ref(false);
// What the changes do to saved connections
const impact: Ref<Array<string>> = ref([]);

const saving = ref(false);
// Base models the user moved, to say which ones were moved
const touched: Ref<Set<string>> = ref(new Set());
const announcement = ref('');

//====================================================
// onMounted
//====================================================
onMounted(() => {
	resetDraft();
});

//====================================================
// Computed
//====================================================
const savedBases = computed(() => basesSt.getBases);

const levelText = computed(() => {
	const count = draft.value.length;
	return `${count} hierarchy ${count === 1 ? 'level' : 'levels'}`;
});

const moved = computed(() =>
	movedKeys(
		savedBases.value.map((el) => el._id ?? ''),
		draft.value.filter((el) => el._id).map((el) => el.key),
		touched.value,
	),
);

const removedIds = computed(
	() => new Set(removedItems.value.map((el) => el._id ?? '')),
);

const iconChanged = (item: DraftBase) => {
	const saved = savedBases.value.find((el) => el._id === item._id);
	return !!saved && saved.icon !== item.icon;
};

const changesOf = (item: DraftBase) => {
	const result: Array<string> = [];
	if (!item._id) {
		result.push('New base model');
		return result;
	}

	if (moved.value.has(item.key)) {
		const from = savedBases.value.findIndex((el) => el._id === item._id);
		result.push(`Moved from level ${from + 1}`);
	}

	if (iconChanged(item)) {
		result.push('Icon changed');
	}

	return result;
};

const changeCount = computed(
	() =>
		draft.value.reduce((sum, item) => sum + changesOf(item).length, 0) +
		removedItems.value.length,
);

const deleteLevel = computed(
	() => draft.value.findIndex((el) => el.key === deleteItem.value?.key) + 1,
);

const nameError = computed(() => {
	if (!newName.value) {
		return '';
	}

	if (!/^[a-zA-Z ]+$/.test(newName.value)) {
		return 'Base model names may contain only letters and spaces';
	}

	if (draft.value.some((el) => el.name === newName.value)) {
		return 'A base model with this name exists already';
	}

	return '';
});

const filteredIcons = computed(() => {
	if (!chooseIconFilter.value) {
		return icons.default;
	}

	const lowercaseFilter = chooseIconFilter.value.toLowerCase();
	return icons.default.filter((el) => {
		return el.toLowerCase().includes(lowercaseFilter);
	});
});

//====================================================
// Methods
//====================================================
const resetDraft = () => {
	draft.value = savedBases.value.map((base) => {
		const item: DraftBase = { key: base._id ?? base.name, name: base.name };
		if (base._id) {
			item._id = base._id;
		}
		if (base.icon) {
			item.icon = base.icon;
		}
		return item;
	});
	removedItems.value = [];
	touched.value = new Set();
};

const discardChanges = () => {
	resetDraft();
	closeCreate();
};

const openCreate = () => {
	creating.value = true;
	newName.value = '';
};

const closeCreate = () => {
	creating.value = false;
	newName.value = '';
};

/**
 * Adds a base model at the end, with a random icon, as before
 */
const addBaseModel = async () => {
	if (!newName.value || nameError.value) {
		return;
	}

	const item: DraftBase = {
		key: `new-${newKey++}`,
		name: newName.value,
		icon: `sym_o_${icons.default[Math.floor(Math.random() * icons.default.length)]}`,
	};
	draft.value = [...draft.value, item];
	announcement.value = `${item.name} added at level ${draft.value.length}`;
	closeCreate();

	await nextTick();
	document
		.querySelector(`[data-key="${item.key}"]`)
		?.scrollIntoView({ block: 'nearest' });
};

/**
 * Moves a base model one level, keeping the focus on the arrow used
 */
const move = async (index: number, step: number, direction: string) => {
	const item = draft.value[index];
	if (!item) {
		return;
	}

	draft.value = moveItem(draft.value, index, index + step);
	touched.value = new Set([...touched.value, item.key]);
	announcement.value = `${item.name} moved to level ${index + step + 1}`;

	await nextTick();
	const row = document.querySelector(`[data-key="${item.key}"]`);
	const button =
		row?.querySelector<HTMLButtonElement>(
			`[data-move="${direction}"]:not([disabled])`,
		) ?? row?.querySelector<HTMLButtonElement>('[data-move]:not([disabled])');
	button?.focus();
};

const dragStart = (event: DragEvent, key: string) => {
	dragKey.value = key;
	if (event.dataTransfer) {
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', key);
		// The whole row follows the pointer, not only the handle
		const row = (event.target as HTMLElement).closest('li');
		if (row) {
			event.dataTransfer.setDragImage(row, 16, 16);
		}
	}
};

/**
 * Where the dragged base model would go: before or after the row under the pointer
 */
const dragOver = (event: DragEvent, index: number) => {
	if (!dragKey.value) {
		return;
	}

	const row = event.currentTarget as HTMLElement;
	const box = row.getBoundingClientRect();
	dropIndex.value =
		event.clientY > box.top + box.height / 2 ? index + 1 : index;
};

const drop = () => {
	const from = draft.value.findIndex((el) => el.key === dragKey.value);
	if (from >= 0 && dropIndex.value !== null) {
		const to = from < dropIndex.value ? dropIndex.value - 1 : dropIndex.value;
		if (to !== from) {
			const item = draft.value[from];
			draft.value = moveItem(draft.value, from, to);
			touched.value = new Set([...touched.value, item?.key ?? '']);
			announcement.value = `${item?.name} moved to level ${to + 1}`;
		}
	}

	dragEnd();
};

// Ending without a drop leaves the order as it was
const dragEnd = () => {
	dragKey.value = '';
	dropIndex.value = null;
};

const askDelete = (item: DraftBase) => {
	// Never saved: nothing else depends on it
	if (!item._id) {
		draft.value = draft.value.filter((el) => el.key !== item.key);
		announcement.value = `${item.name} removed`;
		return;
	}

	deleteItem.value = item;
	deleteDialog.value = true;
};

const confirmDelete = () => {
	const item = deleteItem.value;
	if (!item) {
		return;
	}

	const level = draft.value.findIndex((el) => el.key === item.key);
	draft.value = draft.value.filter((el) => el.key !== item.key);
	removedItems.value = [...removedItems.value, { ...item, level }];
	announcement.value = `${item.name} will be deleted when you save`;
};

const undoDelete = (item: DraftBase & { level: number }) => {
	removedItems.value = removedItems.value.filter((el) => el.key !== item.key);
	const { level, ...base } = item;
	const result = [...draft.value];
	result.splice(Math.min(level, result.length), 0, base);
	draft.value = result;
};

const showChooseIconDialog = (index: number) => {
	chooseIconFilter.value = '';
	chosenIcon.value = (draft.value[index]?.icon ?? '').replace(/^sym_o_/, '');
	chooseIconIndex.value = index;
	chooseIconDialog.value = true;
};

const updateIcon = () => {
	const item = draft.value[chooseIconIndex.value];
	if (item && chosenIcon.value) {
		item.icon = `sym_o_${chosenIcon.value}`;
	}
};

const impactOfChanges = async () => {
	// Adding a base model changes no connection, only deleting does
	const removed = removedItems.value.map((el) => el.name);
	if (removed.length === 0) {
		return [];
	}

	try {
		const response = await towerAxios.get('/connections');
		return baseImpact(response.data, removed);
	} catch {
		return [
			'What the deletion does to connections could not be checked: their definitions may match more configurations.',
		];
	}
};

/**
 * Deletes, then saves every base model with its level, as before. Deleting or
 * reordering saved levels is reviewed first.
 */
const saveBases = async (reviewed: boolean) => {
	if (saving.value || changeCount.value === 0) {
		return;
	}

	if (!reviewed) {
		impact.value = await impactOfChanges();
		if (
			removedItems.value.length > 0 ||
			moved.value.size > 0 ||
			impact.value.length > 0
		) {
			reviewDialog.value = true;
			return;
		}
	}

	saving.value = true;

	try {
		for (const item of removedItems.value) {
			await towerAxios.delete(`/baseConfigurations/${item._id}`);
		}

		for (const [index, item] of draft.value.entries()) {
			const base: Base = { name: item.name, sequenceNumber: index };
			if (item.icon) {
				base.icon = item.icon;
			}

			if (item._id) {
				await towerAxios.patch(`/baseConfigurations/${item._id}`, {
					...base,
					_id: item._id,
				});
			} else {
				await towerAxios.post('/baseConfigurations', base);
			}
		}
	} catch (e) {
		const data = (e as AxiosError).response?.data as {
			message?: string;
			baseModelSaved?: boolean;
			reconciliationComplete?: boolean;
		};

		if (
			data?.baseModelSaved === true &&
			data.reconciliationComplete === false
		) {
			// The server committed this mutation. Never retain it as an unsaved
			// draft or imply rollback; reload the persisted hierarchy and stop.
			await basesSt.requestBases(towerAxios);
			resetDraft();
			$q.notify({
				color: 'warning',
				position: 'top',
				icon: 'sym_o_warning',
				message:
					'Base model saved, but index synchronization did not complete. The hierarchy was refreshed. Ask a Tower administrator to resolve the index issue and retry reconciliation; do not resubmit this change.',
			});
			saving.value = false;
			return;
		}

		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: data?.message ? data.message : (e as AxiosError).message,
		});

		// Keep the changes that were not saved: what was saved is the new baseline
		await basesSt.requestBases(towerAxios);
		removedItems.value = removedItems.value.filter((item) =>
			savedBases.value.some((el) => el._id === item._id),
		);
		for (const item of draft.value) {
			const created = savedBases.value.find((el) => el.name === item.name);
			if (!item._id && created?._id) {
				item._id = created._id;
				item.key = created._id;
			}
		}

		saving.value = false;
		return;
	}

	await basesSt.requestBases(towerAxios);
	resetDraft();

	$q.notify({
		color: 'positive',
		position: 'top',
		message: 'Base models updated successfully',
	});

	saving.value = false;
};

//====================================================
// Watch
//====================================================
watch(
	() => changeCount.value > 0,
	(current) => {
		if (current && !saving.value) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>
