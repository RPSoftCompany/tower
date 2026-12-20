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
		back-label="All users"
		detail-label="User details"
		missing-text="This user does not exist, or cannot be shown."
		@select="requestSelect"
	>
		<template #dialogs>
			<unsaved-switch-dialog
				v-model="switchDialog"
				:can-save="!saveBlockedText"
				:current="currentUserClone?.display || 'the new user'"
				:next="pendingUser?.display ?? 'the new user'"
				@discard="confirmSwitch"
				@save="saveAndSwitch"
			/>

			<!-- Consequential operations are confirmed -->
			<q-dialog v-model="confirmDialog.open">
				<q-card class="tw:w-120 tw:max-w-full">
					<q-card-section>
						<div class="text-h6">{{ confirmDialog.title }}</div>
					</q-card-section>
					<q-card-section class="tw:flex tw:flex-col tw:gap-2">
						<div>{{ confirmDialog.text }}</div>
						<div
							v-if="confirmDialog.warning"
							class="tower-inline-warning"
							role="note"
						>
							<q-icon aria-hidden="true" name="sym_o_warning" size="1rem" />
							<span>{{ confirmDialog.warning }}</span>
						</div>
						<div class="tw:text-secondary tw:text-xs">
							Nothing changes until you save.
						</div>
					</q-card-section>
					<q-card-actions align="right">
						<q-btn v-close-popup flat label="Cancel" />
						<q-btn
							v-close-popup
							:class="
								confirmDialog.destructive
									? 'tower-btn-destructive'
									: 'tw:bg-action'
							"
							:label="confirmDialog.action"
							flat
							@click="confirmDialog.onConfirm()"
						/>
					</q-card-actions>
				</q-card>
			</q-dialog>
		</template>

		<!-- Users -->
		<template #list>
			<settings-entity-list
				v-model:search="search"
				:count-text="countText"
				:error="loadError"
				:loading="loading"
				:shown="filteredUsers.length"
				:total="allUsers.length"
				add-label="Add user"
				empty-icon="sym_o_person_off"
				empty-text="Add a user to give someone access to Tower."
				empty-title="No users yet"
				search-label="Find user"
				title="Users"
				@add="requestSelect('new')"
				@retry="getUsers"
			>
				<settings-entity-item
					v-for="user of filteredUsers"
					:key="user._id ?? user.username"
					:active="user._id === selectedId"
					:icon="userIcon(user)"
					:meta="user.technicalUser ? 'Technical' : authLabel(user.type)"
					:name="user.display ?? user.username"
					@select="requestSelect(user._id ?? '')"
				>
					<span
						:class="`tower-status--${statusOf(user).tone}`"
						class="tower-status"
					>
						{{ statusOf(user).label }}
					</span>
				</settings-entity-item>
			</settings-entity-list>
		</template>

		<!-- The chosen user -->
		<empty-state
			v-if="!currentUserClone"
			icon="sym_o_person"
			title="Select a user to view and manage their account."
		/>
		<template v-else>
			<!-- Identity -->
			<header class="tower-entity-header">
				<span class="tower-entity-header__avatar">
					<q-icon
						:name="userIcon(currentUserClone)"
						aria-hidden="true"
						size="1.5rem"
					/>
				</span>
				<div class="tower-flow-text">
					<div
						class="tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-1"
					>
						<h2
							:title="currentUserClone.display"
							class="tower-entity-header__name"
						>
							{{ isNew ? 'New user' : currentUserClone.display }}
						</h2>
						<span
							v-if="!isNew && currentUser"
							:class="`tower-status--${statusOf(currentUser).tone}`"
							class="tower-status"
							>{{ statusOf(currentUser).label }}</span
						>
					</div>
					<div class="tower-entity-header__meta">
						{{ authLabel(currentUserClone.type) }} ·
						{{ classification(currentUserClone) }}
					</div>
				</div>
			</header>

			<div class="tower-detail__sections">
				<!-- A new user -->
				<settings-section
					v-if="isNew"
					description="A local account. It gets a temporary password, shown once after saving, and must change it at the first sign-in."
					icon="sym_o_person_add"
					title="New user"
				>
					<q-input
						aria-required="true"
						ref="usernameInput"
						v-model="currentUserClone.username"
						:rules="[usernameRule]"
						autofocus
						class="tw:max-w-md"
						dense
						label="Username"
						outlined
						@update:model-value="
							currentUserClone.display = String($event ?? '')
						"
					/>
				</settings-section>

				<!-- Account details -->
				<settings-section
					v-else
					description="Identity and authentication information."
					icon="sym_o_info"
					title="Account details"
				>
					<dl class="tower-meta-grid">
						<div>
							<dt>Authentication</dt>
							<dd>{{ authLabel(currentUserClone.type) }}</dd>
						</div>
						<template v-if="isExternal && access">
							<div>
								<dt>Authentication provider</dt>
								<dd class="tw:break-words">{{ providerText }}</dd>
							</div>
							<div v-if="access.provider">
								<dt>Provider type</dt>
								<dd>{{ providerTypes[access.provider.type].label }}</dd>
							</div>
							<div v-if="access.provider">
								<dt>Membership policy</dt>
								<dd>
									{{
										access.provider.policy
											? policyLabels[access.provider.policy]
											: 'Groups assigned in Tower'
									}}
								</dd>
							</div>
						</template>
						<div>
							<dt>Status</dt>
							<dd>
								<span
									:class="`tower-status-text--${statusOf(currentUser).tone}`"
									class="tower-status-text"
									>{{ statusOf(currentUser).label }}</span
								>
							</dd>
						</div>
						<div>
							<dt>Technical user</dt>
							<dd>
								{{
									!canBeTechnical
										? 'Not applicable'
										: currentUser?.technicalUser
											? 'Yes'
											: 'No'
								}}
							</dd>
						</div>
						<div>
							<dt>Force password reset</dt>
							<dd>
								{{
									currentUserClone.type !== UserType.LOCAL
										? 'Not applicable'
										: currentUser?.newUser
											? 'Yes, at the next sign-in'
											: 'No'
								}}
							</dd>
						</div>
						<div v-if="currentUserClone.dn" class="tower-meta-grid__wide">
							<dt>Distinguished name</dt>
							<dd class="tower-mono tw:break-all">
								{{ currentUserClone.dn }}
							</dd>
						</div>
					</dl>
				</settings-section>

				<!-- Groups -->
				<settings-section
					description="Manage the groups assigned to this user."
					icon="sym_o_group"
					:title="isExternal ? 'Groups assigned in Tower' : 'Group membership'"
				>
					<div
						v-if="externalOnly"
						class="tower-inline-warning tw:mb-3"
						role="note"
					>
						<q-icon aria-hidden="true" name="sym_o_info" size="1rem" />
						<span
							>Inactive: {{ access?.provider?.name }} uses the External only
							policy. Groups assigned here are kept but grant no permissions,
							and changing them does not change what this user can do.</span
						>
					</div>
					<p v-if="isAdmin" class="tower-settings-note">
						The administrator has every permission; groups do not apply to it.
					</p>
					<template v-else>
						<field-help>
							<template #default="{ describedBy }">
								<q-select
									:aria-describedby="describedBy"
									hide-bottom-space
									label="Groups"
									v-model="currentUserClone.groups"
									:options="groupOptions"
									clearable
									dense
									multiple
									outlined
									use-input
									@filter="filterGroups"
								>
									<template #selected-item="scope">
										<q-chip
											:class="{
												'tower-group-chip--added':
													!currentUser?.groups.includes(scope.opt),
											}"
											:remove-aria-label="`Remove ${scope.opt}`"
											class="tower-group-chip"
											dense
											removable
											@remove="scope.removeAtIndex(scope.index)"
										>
											<span class="tw:truncate">{{ scope.opt }}</span>
											<span
												v-if="!currentUser?.groups.includes(scope.opt)"
												class="tower-group-chip__new"
												>new</span
											>
										</q-chip>
									</template>
									<template #option="scope">
										<q-item v-bind="scope.itemProps">
											<q-item-section side>
												<q-icon
													:name="
														scope.selected
															? 'sym_o_check_box'
															: 'sym_o_check_box_outline_blank'
													"
													size="1.125rem"
												/>
											</q-item-section>
											<q-item-section>{{ scope.opt }}</q-item-section>
										</q-item>
									</template>
									<template #no-option>
										<q-item>
											<q-item-section class="tw:text-muted"
												>No groups match</q-item-section
											>
										</q-item>
									</template>
								</q-select>
							</template>
							<template #help
								>Type part of a group name to find it, then choose the group to
								add it.</template
							>
						</field-help>
						<p
							v-if="currentUserClone.groups.length === 0 && !externalOnly"
							class="tower-settings-note"
						>
							{{
								access?.provider?.policy
									? 'No groups assigned in Tower: permissions come only from external groups.'
									: 'Not in any group yet: this user can sign in but has no permissions.'
							}}
						</p>
					</template>
				</settings-section>

				<external-access
					v-if="isExternal"
					:access="access"
					:error="accessError"
					:loading="accessLoading"
					:manual="currentUser?.groups ?? []"
					@retry="loadAccess(selectedId!)"
				/>

				<!-- Account management -->
				<settings-section
					v-if="!isNew"
					description="Administrative operations for this account."
					icon="sym_o_key"
					title="Account management"
				>
					<!-- Password -->
					<settings-action-row
						v-if="currentUserClone.type === UserType.LOCAL"
						description="Generate a temporary password, shown once after saving. The user must change it at the next sign-in."
						icon="sym_o_lock_reset"
						title="Reset password"
					>
						<div v-if="pendingReset" class="tower-pending" role="status">
							{{
								currentUserClone.newUser
									? 'A temporary password will be generated when you save.'
									: 'The password reset will be cancelled when you save.'
							}}
						</div>
						<template #action>
							<q-btn
								class="tower-btn-secondary"
								flat
								:label="
									pendingReset
										? 'Undo'
										: currentUser?.newUser
											? 'Cancel reset'
											: 'Reset password'
								"
								no-caps
								@click="resetPassword"
							/>
						</template>
					</settings-action-row>
					<settings-action-row
						v-else
						:description="
							currentUserClone.type === UserType.LDAP
								? 'This account authenticates through LDAP. Its password is managed in the directory, outside Tower.'
								: 'This account authenticates through single sign-on. Its password is managed by the identity provider, outside Tower.'
						"
						icon="sym_o_lock"
						title="Password"
					>
						<template #action>
							<span class="tower-tag">External authentication</span>
						</template>
					</settings-action-row>

					<!-- Block -->
					<settings-action-row
						v-if="!isAdmin"
						:description="
							currentUser?.blocked
								? 'Let this user access Tower again.'
								: 'Prevent this user from accessing Tower: signing in, open sessions and access tokens all stop working.'
						"
						:title="currentUser?.blocked ? 'Unblock user' : 'Block user'"
						icon="sym_o_block"
					>
						<div v-if="pendingBlock" class="tower-pending" role="status">
							{{
								currentUserClone.blocked
									? 'Will be blocked when you save.'
									: 'Will be unblocked when you save.'
							}}
						</div>
						<template #action>
							<q-btn
								v-if="pendingBlock"
								class="tower-btn-secondary"
								flat
								label="Undo"
								no-caps
								@click="currentUserClone.blocked = !!currentUser?.blocked"
							/>
							<q-btn
								v-else-if="currentUser?.blocked"
								class="tower-btn-secondary"
								flat
								label="Unblock user"
								no-caps
								@click="currentUserClone.blocked = false"
							/>
							<q-btn
								v-else
								class="tower-btn-destructive"
								flat
								label="Block user"
								no-caps
								@click="askBlock"
							/>
						</template>
					</settings-action-row>

					<!-- Technical user -->
					<settings-action-row
						v-if="canBeTechnical"
						description="For scripts and API calls: the account gets an access token that never expires."
						icon="sym_o_api"
						title="Technical user"
					>
						<div v-if="pendingTechnical" class="tower-pending" role="status">
							{{
								currentUserClone.technicalUser
									? 'Will become a technical user when you save; its token is shown here then.'
									: 'Will stop being a technical user when you save.'
							}}
						</div>
						<div v-else-if="accessToken" class="tower-token">
							<span class="tower-token__label">Access token</span>
							<code class="tower-token__value">{{
								tokenVisible ? accessToken : '••••••••••••••••'
							}}</code>
							<q-btn
								:aria-label="tokenVisible ? 'Hide token' : 'Show token'"
								:icon="
									tokenVisible ? 'sym_o_visibility_off' : 'sym_o_visibility'
								"
								flat
								padding="xs"
								@click="tokenVisible = !tokenVisible"
							/>
							<q-btn
								aria-label="Copy token"
								flat
								icon="sym_o_content_copy"
								padding="xs"
								@click="copyTokenToClipboard"
							/>
						</div>
						<template #action>
							<q-btn
								v-if="pendingTechnical"
								class="tower-btn-secondary"
								flat
								label="Undo"
								no-caps
								@click="
									currentUserClone.technicalUser =
										currentUser?.technicalUser ?? false
								"
							/>
							<q-btn
								v-else
								class="tower-btn-secondary"
								flat
								:label="
									currentUser?.technicalUser
										? 'Revoke technical user'
										: 'Set as technical user'
								"
								no-caps
								@click="askTechnical"
							/>
						</template>
					</settings-action-row>
				</settings-section>
			</div>
		</template>
		<save-panel
			v-if="currentUserClone"
			:blocked-text="saveBlockedText"
			:change-count="changeCount"
			:loading="saving"
			:save-enabled="isDifferent"
			class="tower-detail__save"
			discardable
			@discard="discardChanges"
			@save-clicked="saveUser"
		/>
	</settings-master-detail>
</template>

<script lang="ts" setup>
import FieldHelp from 'components/basic/fieldHelp.vue';
import { computed, nextTick, onMounted, reactive, ref, Ref, watch } from 'vue';
import { User, UserType } from 'pages/settings/types/user';
import { towerAxios } from 'boot/axios';
import { Group } from 'pages/settings/types/group';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import UnsavedSwitchDialog from 'components/settings/unsavedSwitchDialog.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import ExternalAccess from 'components/settings/externalAccess.vue';
import { policyLabels, providerTypes } from 'components/settings/providers';
import { useUserAccess } from 'components/settings/useUserAccess';
import SettingsActionRow from 'components/settings/settingsActionRow.vue';
import { copyToClipboard, useQuasar } from 'quasar';
import { navigationStore, UnsavedEditor } from 'stores/navigation';
import SettingsMasterDetail from 'components/settings/settingsMasterDetail.vue';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const navigationSt = navigationStore();
const {
	access,
	loading: accessLoading,
	error: accessError,
	load: loadAccess,
	clear: clearAccess,
} = useUserAccess();

//====================================================
// Data
//====================================================
const allUsers: Ref<Array<User>> = ref([]);
const allGroups: Ref<Array<string>> = ref([]);
const groupOptions: Ref<Array<string>> = ref([]);

// The user shown: its id, or 'new' while a user is being added
const selectedId: Ref<string | null> = ref(null);
const currentUser: Ref<User | null> = ref(null);
const currentUserClone: Ref<User | null> = ref(null);

const loading = ref(false);
const loadError = ref(false);
const saving = ref(false);
const search = ref('');

const accessToken = ref('');
const tokenVisible = ref(false);

// In turns, when the list and the details do not fit side by side
const detailOpen = ref(false);
// Loaded once, so that a user of the address can be found
const loaded = ref(false);

// Switching away from unsaved changes
const switchDialog = ref(false);
const pendingId: Ref<string | null> = ref(null);

const confirmDialog = reactive({
	open: false,
	title: '',
	text: '',
	warning: '',
	action: '',
	destructive: false,
	onConfirm: () => {},
});

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await getUsers();
});

//====================================================
// Computed
//====================================================
const isNew = computed(() => selectedId.value === 'new');
const isAdmin = computed(() => currentUserClone.value?.username === 'admin');

const isExternal = computed(() => currentUser.value?.type === UserType.OPEN_ID);

const externalOnly = computed(
	() => isExternal.value && access.value?.provider?.policy === 'externalOnly',
);

const providerText = computed(() => {
	if (access.value?.provider) {
		const { name, enabled } = access.value.provider;
		return enabled ? name : `${name} (disabled)`;
	}

	return access.value?.review
		? 'Not associated: the account awaits review'
		: 'The provider was deleted';
});

// LDAP accounts and the administrator cannot be technical users. Single
// sign-on accounts cannot become one, but one from before can be revoked.
const canBeTechnical = computed(() => {
	return (
		!!currentUserClone.value &&
		currentUserClone.value.type !== UserType.LDAP &&
		(!isExternal.value || !!currentUser.value?.technicalUser) &&
		!isAdmin.value
	);
});

const filteredUsers = computed(() => {
	const text = search.value?.toLowerCase() ?? '';
	if (!text) {
		return allUsers.value;
	}

	return allUsers.value.filter((user) => {
		return (
			(user.display ?? '').toLowerCase().includes(text) ||
			user.username.toLowerCase().includes(text)
		);
	});
});

const countText = computed(() => {
	const total = allUsers.value.length;
	const word = total === 1 ? 'account' : 'accounts';
	return search.value
		? `${filteredUsers.value.length} of ${total} ${word}`
		: `${total} ${word}`;
});

const pendingUser = computed(() => {
	return allUsers.value.find((el) => el._id === pendingId.value) ?? null;
});

const pendingReset = computed(() => {
	return (
		!!currentUser.value &&
		currentUserClone.value?.newUser !== currentUser.value.newUser
	);
});

const pendingBlock = computed(() => {
	return (
		!!currentUser.value &&
		!!currentUserClone.value?.blocked !== !!currentUser.value.blocked
	);
});

const pendingTechnical = computed(() => {
	return (
		!!currentUser.value &&
		!!currentUserClone.value?.technicalUser !==
			!!currentUser.value.technicalUser
	);
});

const groupsChanged = computed(() => {
	if (!currentUser.value || !currentUserClone.value) {
		return false;
	}

	const before = currentUser.value.groups;
	const after = currentUserClone.value.groups;
	return (
		before.length !== after.length || after.some((el) => !before.includes(el))
	);
});

const changeCount = computed(() => {
	return [
		pendingReset.value,
		pendingBlock.value,
		pendingTechnical.value,
		groupsChanged.value,
	].filter(Boolean).length;
});

const saveBlockedText = computed(() => {
	if (!isNew.value || !currentUserClone.value) {
		return '';
	}

	const result = usernameRule(currentUserClone.value.username);
	return result === true ? '' : result;
});

const isDifferent = computed(() => {
	if (isNew.value) {
		return !!currentUserClone.value;
	}

	return changeCount.value > 0;
});

//====================================================
// Methods
//====================================================
/**
 * How an account signs in, in words
 */
const authLabel = (type?: UserType) => {
	if (type === UserType.LDAP) {
		return 'LDAP';
	}

	if (type === UserType.OPEN_ID) {
		return 'Single sign-on';
	}

	return 'Local account';
};

const classification = (user: User) => {
	if (user.username === 'admin' && user.type === UserType.LOCAL) {
		return 'Built-in administrator';
	}

	return user.technicalUser ? 'Technical account' : 'User account';
};

const userIcon = (user: User) => {
	return user.technicalUser ? 'sym_o_memory' : 'sym_o_person';
};

const statusOf = (user: User | null) => {
	if (user?.blocked) {
		return { label: 'Blocked', tone: 'error' };
	}

	if (user?.temporaryBlocked) {
		return { label: 'Temporarily blocked', tone: 'warning' };
	}

	return { label: 'Active', tone: 'success' };
};

const usernameRule = (value: string) => {
	if (!value?.trim()) {
		return 'Enter a username';
	}

	if (allUsers.value.some((el) => el.username === value)) {
		return 'A user with this username exists already';
	}

	return true;
};

const filterGroups = (
	value: string,
	update: (callback: () => void) => void,
) => {
	update(() => {
		const text = value.toLowerCase();
		groupOptions.value = allGroups.value.filter((el) =>
			el.toLowerCase().includes(text),
		);
	});
};

/**
 * getUsers
 */
const getUsers = async () => {
	loading.value = true;
	loadError.value = false;

	try {
		const filterUsers = {
			order: 'username ASC',
		};

		const responseUsers = await towerAxios.get(
			`/members?filter=${JSON.stringify(filterUsers, undefined, '')}`,
		);

		if (responseUsers.status === 200) {
			allUsers.value = responseUsers.data.map((user: User) => ({
				newUser: user.newUser,
				groups: user.groups,
				blocked: user.blocked,
				temporaryBlocked: user.temporaryBlocked,
				technicalUser: user.technicalUser,
				display: user.type === 'ldap' ? user.display : user.username,
				dn: user.dn,
				type: user.type,
				username: user.username,
				_id: user._id,
				realm: user.realm,
			}));
		}

		const filterGroups = {
			order: 'name ASC',
		};

		const responseGroups = await towerAxios.get(
			`/groups?$filter=${JSON.stringify(filterGroups, undefined, '')}`,
		);
		if (responseGroups.status === 200) {
			allGroups.value = responseGroups.data.map((group: Group) => group.name);
			groupOptions.value = allGroups.value;
		}
		loaded.value = true;
	} catch (e) {
		loadError.value = true;
	}

	loading.value = false;
};

// A user of the address: one of the list, or a new one
const canShow = (id: string) =>
	id === 'new' || allUsers.value.some((el) => el._id === id);

// The question of Tower can save the changes too
const editor: UnsavedEditor = {
	label: () => currentUserClone.value?.display || 'the new user',
	canSave: () => !saveBlockedText.value,
	save: () => saveUser(),
};

/**
 * Shows a user, or asks first when there are unsaved changes
 */
const requestSelect = (id: string) => {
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

const saveAndSwitch = async () => {
	const next = pendingId.value;
	if (await saveUser()) {
		if (next) {
			select(next);
		}
	}
};

const confirmSwitch = () => {
	if (pendingId.value) {
		select(pendingId.value);
	}
};

/**
 * Shows a user: its details always come from the same, current selection
 */
const select = (id: string) => {
	selectedId.value = id;
	detailOpen.value = true;
	accessToken.value = '';
	tokenVisible.value = false;
	clearAccess();

	if (id === 'new') {
		currentUser.value = null;
		currentUserClone.value = {
			newUser: true,
			technicalUser: false,
			groups: [],
			blocked: false,
			username: '',
			type: UserType.LOCAL,
			display: '',
		};
		return;
	}

	const user = allUsers.value.find((el) => el._id === id) ?? null;
	currentUser.value = user;
	currentUserClone.value = user ? cloneUser(user) : null;

	if (user?.type === UserType.OPEN_ID) {
		void loadAccess(id);
	} else if (user?.technicalUser) {
		void loadToken(id);
	}
};

const cloneUser = (user: User): User => ({
	...user,
	groups: [...user.groups],
});

/**
 * The access token of a technical user; ignored if another user was chosen meanwhile
 */
const loadToken = async (id: string) => {
	try {
		const response = await towerAxios.get(
			`/members/getTechnicalUserToken?userId=${id}`,
		);
		if (response.status === 200 && selectedId.value === id) {
			accessToken.value = response.data;
		}
	} catch (e) {
		// IGNORE
	}
};

const discardChanges = () => {
	if (isNew.value) {
		selectedId.value = null;
		currentUserClone.value = null;
		detailOpen.value = false;
		return;
	}

	if (currentUser.value) {
		currentUserClone.value = cloneUser(currentUser.value);
	}
};

const askBlock = () => {
	const name = currentUserClone.value?.display ?? '';
	Object.assign(confirmDialog, {
		open: true,
		title: `Block ${name}?`,
		text: `${name} will not be able to sign in, and their open sessions and access tokens will stop working.`,
		warning: '',
		action: 'Block user',
		destructive: true,
		onConfirm: () => {
			if (currentUserClone.value) {
				currentUserClone.value.blocked = true;
			}
		},
	});
};

const askTechnical = () => {
	const name = currentUserClone.value?.display ?? '';
	const set = !currentUser.value?.technicalUser;
	Object.assign(confirmDialog, {
		open: true,
		title: set
			? `Make ${name} a technical user?`
			: `Revoke technical user from ${name}?`,
		text: set
			? `${name} gets an access token for scripts and API calls, shown here after saving. Their current sessions end.`
			: `The access token of ${name} is deleted, so scripts that use it stop working. Their current sessions end too.`,
		warning: set ? 'The access token never expires.' : '',
		action: set ? 'Set as technical user' : 'Revoke technical user',
		destructive: !set,
		onConfirm: () => {
			if (currentUserClone.value) {
				currentUserClone.value.technicalUser = set;
			}
		},
	});
};

/**
 * copyTokenToClipboard
 */
const copyTokenToClipboard = () => {
	if (accessToken.value) {
		copyToClipboard(accessToken.value);
		$q.notify({ position: 'top', message: 'Token copied' });
	}
};

/**
 * resetPassword
 */
const resetPassword = () => {
	if (currentUserClone.value) {
		currentUserClone.value.newUser = !currentUserClone.value.newUser;
	}
};

/**
 * randomPassword
 */
const randomPassword = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(12)), (el) =>
		el.toString(16).padStart(2, '0'),
	).join('');

/**
 * showTemporaryPassword
 */
const showTemporaryPassword = (username: string, password: string) => {
	$q.notify({
		color: 'dark',
		position: 'top',
		timeout: 0,
		message: `Temporary password of ${username}: ${password}`,
		caption: 'It will not be shown again',
		actions: [
			{
				label: 'Copy',
				color: 'secondary',
				noDismiss: true,
				handler: () => copyToClipboard(password),
			},
			{ label: 'Close', color: 'secondary' },
		],
	});
};

/**
 * saveUser
 */
const saveUser = async () => {
	if (!currentUserClone.value || saving.value) {
		return false;
	}

	const creating = isNew.value;
	saving.value = true;

	let toSave: User = { ...currentUserClone.value };
	delete toSave.temporaryBlocked;
	if (toSave.type === UserType.OPEN_ID) {
		// Refused here; revoking an old technical account is its own request
		delete (toSave as Partial<User>).technicalUser;
	}

	if (toSave.type === 'local') {
		toSave = {
			type: UserType.LOCAL,
			blocked: !!toSave.blocked,
			username: toSave.username,
			technicalUser: toSave.technicalUser,
			newUser: toSave.newUser,
			groups: toSave.groups,
		};
	}

	let temporaryPassword = '';
	if (currentUserClone.value.newUser && !currentUser.value?.newUser) {
		temporaryPassword = randomPassword();
		toSave.password = temporaryPassword;
	}

	try {
		if (!creating) {
			await towerAxios.patch(`/members/${currentUserClone.value._id}`, toSave);
		} else {
			await towerAxios.post('/members', toSave);
		}

		if (temporaryPassword) {
			showTemporaryPassword(toSave.username, temporaryPassword);
		}

		await getUsers();

		const user = allUsers.value.find((el) => {
			return creating
				? el.username === currentUserClone.value?.username
				: el._id === currentUser.value?._id;
		});

		if (user) {
			if (
				currentUserClone.value.technicalUser !==
				(currentUser.value?.technicalUser ?? false)
			) {
				await towerAxios.post(
					`/members/setAsTechnicalUser?isTechUser=${currentUserClone.value.technicalUser}&userId=${user._id}`,
				);
				await getUsers();
			}

			select(user._id ?? '');
		}
	} catch (e) {
		// The changes stay, so that saving can be tried again
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving user data',
		});

		saving.value = false;
		return false;
	}

	$q.notify({
		color: 'positive',
		position: 'top',
		message: 'User data saved successfully',
	});

	saving.value = false;
	await nextTick();
	return true;
};

//====================================================
// watch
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
