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
	<settings-master-detail
		v-model:open="detailOpen"
		:dirty="isDifferent"
		:discard="discardChanges"
		:editor="editor"
		:has="canShow"
		:ready="loaded"
		:selected="selectedId"
		back-label="All groups"
		detail-label="Group details"
		missing-text="This group does not exist, or cannot be shown."
		@select="requestSelect"
	>
		<template #dialogs>
			<unsaved-switch-dialog
				v-model="switchDialog"
				:can-save="!nameError"
				:current="currentName"
				:next="pendingGroup?.name ?? 'the new group'"
				@discard="select(pendingId ?? '')"
				@save="saveAndSwitch"
			/>

			<!-- Administrator access changes are confirmed when saving -->
			<q-dialog v-model="adminDialog">
				<q-card class="tw:w-120 tw:max-w-full">
					<q-card-section>
						<div class="text-h6">
							{{
								grantsAdmin
									? `Grant Administrator to ${currentName}?`
									: `Revoke Administrator from ${currentName}?`
							}}
						</div>
					</q-card-section>
					<q-card-section>
						{{
							grantsAdmin
								? `Every member of ${currentName} gets every permission and access to Settings, from their next request.`
								: `Members of ${currentName} lose administrator access from their next request, unless another of their groups grants it.`
						}}
					</q-card-section>
					<q-card-actions align="right">
						<q-btn v-close-popup flat label="Cancel" />
						<q-btn
							v-close-popup
							:class="grantsAdmin ? 'tw:bg-action' : 'tower-btn-destructive'"
							:label="grantsAdmin ? 'Grant and save' : 'Revoke and save'"
							flat
							@click="saveGroup(true)"
						/>
					</q-card-actions>
				</q-card>
			</q-dialog>

			<q-dialog v-model="deleteDialog">
				<q-card class="tw:w-120 tw:max-w-full">
					<q-card-section>
						<div class="text-h6">Delete {{ currentGroup?.name }}?</div>
					</q-card-section>
					<q-card-section>
						Its members lose the permissions it grants. The users themselves are
						not deleted.
					</q-card-section>
					<q-card-section v-if="mappingWarning" class="tw:pt-0">
						<div class="tower-inline-warning" role="note">
							<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
							<span>{{ mappingWarning }}</span>
						</div>
					</q-card-section>
					<q-card-actions align="right">
						<q-btn v-close-popup flat label="Cancel" />
						<q-btn
							v-close-popup
							class="tower-btn-destructive"
							flat
							label="Delete group"
							@click="deleteGroup"
						/>
					</q-card-actions>
				</q-card>
			</q-dialog>
		</template>
		<template #list>
			<!-- Groups -->
			<settings-entity-list
				v-model:search="search"
				:count-text="countText"
				:error="loadError"
				:loading="loading"
				:shown="filteredGroups.length"
				:total="allGroups.length"
				add-label="Add group"
				empty-icon="sym_o_group_off"
				empty-text="Add a group to give its members permissions."
				empty-title="No groups available."
				search-label="Find group"
				title="Groups"
				@add="requestSelect('new')"
				@retry="getAllGroups"
			>
				<settings-entity-item
					v-for="group of filteredGroups"
					:key="group._id ?? group.name"
					:active="group._id === selectedId"
					:meta="groupMeta(group)"
					:name="group.name"
					icon="sym_o_group"
					@select="requestSelect(group._id ?? '')"
				/>
			</settings-entity-list>
		</template>
		<!-- The chosen group -->
		<empty-state
			v-if="!selectedId"
			icon="sym_o_group"
			title="Select a group to view and manage its permissions."
		/>
		<template v-else>
			<header class="tower-entity-header">
				<span class="tower-entity-header__avatar">
					<q-icon aria-hidden="true" name="sym_o_group" size="1.5rem" />
				</span>
				<div class="tower-flow-text">
					<h2 :title="currentGroup?.name" class="tower-entity-header__name">
						{{ isNew ? 'New group' : currentGroup?.name }}
					</h2>
					<div class="tower-entity-header__meta">{{ grantedText }}</div>
				</div>
				<q-btn
					v-if="!isNew"
					:aria-label="`More actions for ${currentGroup?.name}`"
					class="tower-btn-secondary"
					flat
					icon="sym_o_more_horiz"
					padding="xs"
				>
					<q-menu anchor="bottom right" self="top right">
						<q-list dense role="menu">
							<q-item
								v-close-popup
								class="tower-menu-destructive"
								role="menuitem"
								clickable
								@click="deleteDialog = true"
							>
								<q-item-section avatar>
									<q-icon name="sym_o_delete" size="1.125rem" />
								</q-item-section>
								<q-item-section>Delete group</q-item-section>
							</q-item>
						</q-list>
					</q-menu>
				</q-btn>
			</header>

			<div class="tower-detail__sections">
				<settings-section
					v-if="isNew"
					description="Name the group, then choose its permissions."
					icon="sym_o_group_add"
					title="New group"
				>
					<q-input
						aria-required="true"
						v-model="newName"
						:rules="[() => !nameError || nameError]"
						autofocus
						class="tw:max-w-md"
						dense
						label="Group name"
						outlined
					/>
				</settings-section>

				<settings-section
					description="Manage permissions assigned to this group."
					icon="sym_o_shield"
					title="Permissions"
				>
					<permission-editor
						v-model="currentRoles"
						:catalog="catalog"
						:disable="saving"
						:saved="savedRoles"
					/>
				</settings-section>

				<group-mappings :group="currentGroup" :registry="registry" />
			</div>
		</template>
		<save-panel
			v-if="selectedId"
			:blocked-text="nameError"
			:change-count="isNew ? 0 : changeCount"
			:loading="saving"
			:save-enabled="isDifferent"
			class="tower-detail__save"
			discardable
			@discard="discardChanges"
			@save-clicked="saveGroup(false)"
		/>
	</settings-master-detail>
</template>

<script lang="ts" setup>
import { Group } from 'pages/settings/types/group';
import { computed, onMounted, ref, Ref, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import { Role } from 'pages/settings/types/Role';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import UnsavedSwitchDialog from 'components/settings/unsavedSwitchDialog.vue';
import PermissionEditor from 'components/settings/permissionEditor.vue';
import GroupMappings from 'components/settings/groupMappings.vue';
import { useMappings } from 'components/settings/useMappings';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { navigationStore, UnsavedEditor } from 'stores/navigation';
import SettingsMasterDetail from 'components/settings/settingsMasterDetail.vue';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const navigationSt = navigationStore();
const route = useRoute();
const router = useRouter();
const registry = useMappings();

//====================================================
// Data
//====================================================
const allGroups: Ref<Array<Group>> = ref([]);
const allRoles: Ref<Array<Role>> = ref([]);

// The group shown: its id, or 'new' while a group is being added
const selectedId: Ref<string | null> = ref(null);
// Its permissions, with unsaved changes, and as saved
const currentRoles: Ref<Array<string>> = ref([]);
const savedRoles: Ref<Array<string>> = ref([]);
const newName = ref('');

const loading = ref(false);
const loadError = ref(false);
const saving = ref(false);
const search = ref('');

const detailOpen = ref(false);
// Loaded once, so that a group of the address can be found
const loaded = ref(false);

// Links of 4.0 and of the mappings of a provider: ?group=, now ?item=
if (typeof route.query.group === 'string' && !route.query.item) {
	const { group, ...query } = route.query;
	void router.replace({ query: { ...query, item: group } });
}

const switchDialog = ref(false);
const pendingId: Ref<string | null> = ref(null);
const adminDialog = ref(false);
const deleteDialog = ref(false);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	void registry.load();
	await getAllGroups();
});

const canShow = (id: string) =>
	id === 'new' || allGroups.value.some((el) => el._id === id);

// The question of Tower can save the changes too; a change of administrator
// access is still confirmed first
const editor: UnsavedEditor = {
	label: () => currentName.value,
	canSave: () => !nameError.value,
	save: () => saveGroup(false),
};

//====================================================
// Computed
//====================================================
const isNew = computed(() => selectedId.value === 'new');

const currentGroup = computed(() => {
	return allGroups.value.find((el) => el._id === selectedId.value) ?? null;
});

const currentName = computed(() => {
	return isNew.value
		? newName.value || 'the new group'
		: (currentGroup.value?.name ?? '');
});

const pendingGroup = computed(() => {
	return allGroups.value.find((el) => el._id === pendingId.value) ?? null;
});

// Every permission there is, and any a group has that is not defined anymore
const catalog = computed(() => {
	const names = new Set(allRoles.value.map((el) => el.name));
	for (const group of allGroups.value) {
		group.roles.forEach((el) => names.add(el));
	}

	return Array.from(names).sort();
});

const filteredGroups = computed(() => {
	const text = search.value?.toLowerCase() ?? '';
	return text
		? allGroups.value.filter((el) => el.name.toLowerCase().includes(text))
		: allGroups.value;
});

const countText = computed(() => {
	const total = allGroups.value.length;
	const word = total === 1 ? 'group' : 'groups';
	return search.value
		? `${filteredGroups.value.length} of ${total} ${word}`
		: `${total} ${word}`;
});

const changeCount = computed(() => {
	const added = currentRoles.value.filter(
		(el) => !savedRoles.value.includes(el),
	).length;
	const removed = savedRoles.value.filter(
		(el) => !currentRoles.value.includes(el),
	).length;
	return added + removed;
});

const isDifferent = computed(() => isNew.value || changeCount.value > 0);

const nameError = computed(() => {
	if (!isNew.value) {
		return '';
	}

	if (!newName.value.trim()) {
		return 'Enter a group name';
	}

	if (allGroups.value.some((el) => el.name === newName.value)) {
		return 'A group with this name exists already';
	}

	return '';
});

const grantedText = computed(() => {
	const total = catalog.value.length;
	return `${currentRoles.value.length} of ${total} ${total === 1 ? 'permission' : 'permissions'} granted`;
});

// Deleting a group keeps its mappings, which then grant nothing
const mappingWarning = computed(() => {
	if (registry.error.value || registry.loading.value) {
		return 'External group mappings are not loaded. Any that this group has will stay in Authentication and grant nothing.';
	}

	const count = registry.mappings.value.filter(
		(el) => el.groupId === selectedId.value,
	).length;
	return count === 0
		? ''
		: `${count} external group ${count === 1 ? 'mapping' : 'mappings'} will grant nothing anymore. A new group with the same name does not restore ${count === 1 ? 'it' : 'them'}. Remove ${count === 1 ? 'it' : 'them'} here first, or later in Authentication.`;
});

const grantsAdmin = computed(() => currentRoles.value.includes('admin'));

//====================================================
// Methods
//====================================================
const groupMeta = (group: Group) => {
	const count = group.roles.length;
	const text = `${count} ${count === 1 ? 'permission' : 'permissions'}`;
	return group._id === selectedId.value && changeCount.value > 0
		? `${text} · unsaved changes`
		: text;
};

/**
 * getAllGroups
 */
const getAllGroups = async () => {
	loading.value = true;
	loadError.value = false;

	try {
		const filter = {
			order: 'name ASC',
		};

		let response = await towerAxios.get(
			`groups?filter=${JSON.stringify(filter, undefined, '')}`,
		);

		if (response.status === 200) {
			allGroups.value = response.data;
		}

		response = await towerAxios.get(
			`Roles?filter=${JSON.stringify(filter, undefined, '')}`,
		);

		if (response.status === 200) {
			allRoles.value = response.data;
		}
		loaded.value = true;
	} catch (e) {
		loadError.value = true;
	}

	loading.value = false;
};

/**
 * Shows a group, or asks first when there are unsaved changes
 */
const requestSelect = (id: string) => {
	if (saving.value) {
		return;
	}

	if (id === selectedId.value) {
		detailOpen.value = true;
		return;
	}

	if (isDifferent.value) {
		pendingId.value = id;
		switchDialog.value = true;
		return;
	}

	select(id);
};

const select = (id: string) => {
	selectedId.value = id || null;
	detailOpen.value = !!id;
	newName.value = '';

	const group = allGroups.value.find((el) => el._id === id);
	savedRoles.value = group ? [...group.roles].sort() : [];
	currentRoles.value = [...savedRoles.value];
};

const discardChanges = () => {
	if (isNew.value) {
		select('');
		return;
	}

	currentRoles.value = [...savedRoles.value];
};

const saveAndSwitch = async () => {
	const next = pendingId.value;
	if (await saveGroup(false)) {
		select(next ?? '');
	}
};

/**
 * Saves the permissions of the group being edited when saving started
 */
const saveGroup = async (confirmed: boolean) => {
	if (saving.value || !selectedId.value || nameError.value) {
		return false;
	}

	if (!confirmed && savedRoles.value.includes('admin') !== grantsAdmin.value) {
		adminDialog.value = true;
		return false;
	}

	const id = selectedId.value;
	const roles = [...currentRoles.value];
	const saved = [...savedRoles.value];
	saving.value = true;

	try {
		if (id === 'new') {
			const name = newName.value;
			await towerAxios.post('/groups', { name, roles });
			await getAllGroups();
			const created = allGroups.value.find((el) => el.name === name);
			select(created?._id ?? '');
		} else {
			for (const role of roles.filter((el) => !saved.includes(el))) {
				await towerAxios.post(
					`/groups/${id}/role?role=${encodeURIComponent(role)}`,
				);
			}

			for (const role of saved.filter((el) => !roles.includes(el))) {
				await towerAxios.delete(
					`/groups/${id}/role?role=${encodeURIComponent(role)}`,
				);
			}

			const group = allGroups.value.find((el) => el._id === id);
			if (group) {
				group.roles = roles;
			}
			savedRoles.value = [...roles].sort();
		}
	} catch (e) {
		// Some changes may have been saved: compare with what is saved now,
		// and keep the rest of the changes to save again
		await getAllGroups();
		const group = allGroups.value.find((el) => el._id === id);
		if (group && selectedId.value === id) {
			savedRoles.value = [...group.roles].sort();
		}

		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving group data',
		});

		saving.value = false;
		return false;
	}

	$q.notify({
		color: 'positive',
		position: 'top',
		message: 'Group data saved successfully',
	});

	saving.value = false;
	return true;
};

/**
 * deleteGroup
 */
const deleteGroup = async () => {
	const group = currentGroup.value;
	if (!group?._id) {
		return;
	}

	saving.value = true;

	try {
		await towerAxios.delete(`/groups/${group._id}`);
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error deleting group',
		});

		saving.value = false;
		return;
	}

	$q.notify({
		color: 'positive',
		position: 'top',
		message: 'Group removed successfully',
	});

	saving.value = false;
	select('');
	void registry.load();
	await getAllGroups();
};

//====================================================
// Watch
//====================================================
watch(
	() => isDifferent.value,
	(current) => {
		if (current && !saving.value) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>
