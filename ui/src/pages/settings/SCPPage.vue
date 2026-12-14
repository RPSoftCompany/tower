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
	<div class="tower-master-detail">
		<unsaved-switch-dialog
			v-model="switchDialog"
			:can-save="problems.length === 0"
			:current="titleOf(draft)"
			:next="pendingTitle"
			@discard="confirmSwitch"
			@save="saveAndSwitch"
		/>

		<!-- Consequential operations are confirmed -->
		<q-dialog v-model="confirm.open">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">{{ confirm.title }}</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-2">
					<div v-for="line of confirm.lines" :key="line">{{ line }}</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" no-caps />
					<q-btn
						v-close-popup
						:label="confirm.action"
						class="tower-btn-destructive"
						flat
						no-caps
						@click="confirm.run"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<settings-entity-list
			v-show="!narrow || !detailOpen"
			v-model:search="search"
			:count-text="countText"
			:error="loadError"
			:loading="loading && connections.length === 0"
			:shown="shownConnections.length"
			:total="connections.length"
			add-label="Add connection"
			empty-icon="sym_o_dns"
			empty-text="Add a connection to upload configurations to a server."
			empty-title="No server connections configured."
			search-label="Find server"
			title="Connections"
			@add="requestSelect('new')"
			@retry="load"
		>
			<settings-entity-item
				v-if="selectedId === 'new'"
				:active="true"
				:meta="metaOf(draft, 0)"
				:name="draft?.host || 'New connection'"
				icon="sym_o_dns"
			>
				<span class="tower-pending tw:mt-0">New</span>
			</settings-entity-item>
			<settings-entity-item
				v-for="connection of shownConnections"
				:key="connection._id ?? ''"
				:active="connection._id === selectedId"
				:meta="metaOf(connection, connection.items.length)"
				:name="connection.host"
				icon="sym_o_dns"
				@select="requestSelect(connection._id ?? '')"
			>
				<span
					v-if="connection._id === selectedId && changeCount > 0"
					class="tower-pending tw:mt-0"
					>Modified</span
				>
			</settings-entity-item>
		</settings-entity-list>

		<!-- The chosen server -->
		<section
			v-show="!narrow || detailOpen"
			aria-label="Server connection"
			class="tower-detail"
		>
			<q-btn
				v-if="narrow"
				class="tw:self-start"
				flat
				icon="sym_o_arrow_back"
				label="All connections"
				no-caps
				@click="detailOpen = false"
			/>
			<empty-state
				v-if="!draft || !saved"
				icon="sym_o_dns"
				title="Select a server connection to view and manage its settings and uploads."
			/>
			<div v-else ref="formArea" class="tower-scp">
				<header class="tower-entity-header">
					<span class="tower-entity-header__avatar">
						<q-icon aria-hidden="true" name="sym_o_dns" size="1.5rem" />
					</span>
					<div class="tw:flex-1 tw:min-w-0">
						<div
							class="tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-1"
						>
							<h2 :title="draft.host" class="tower-entity-header__name">
								{{ titleOf(draft) }}
							</h2>
							<span v-if="isNew" class="tower-pending tw:mt-0"
								>New connection, not saved yet</span
							>
						</div>
						<div class="tower-entity-header__meta">
							Server connection · {{ uploadsText(activeUploads.length) }}
						</div>
					</div>
					<q-btn
						:aria-label="
							isNew ? 'Remove the new connection' : `Delete ${draft.host}`
						"
						class="tower-btn-secondary"
						flat
						icon="sym_o_delete"
						padding="sm"
						@click="askDelete"
					/>
				</header>

				<validation-summary
					v-if="showSummary"
					:problems="problems"
					:scope="formArea"
					@reveal="revealProblems"
				/>

				<settings-section
					description="Configure the address and sign-in details for the server."
					title="Server details"
				>
					<div class="tower-connection-fields">
						<q-input
							aria-required="true"
							ref="hostInput"
							v-model="draft.host"
							:error="!!errorOf('host')"
							:error-message="errorOf('host')"
							class="tower-mono-input"
							hide-bottom-space
							label="Host"
							outlined
							@blur="touch('host')"
						/>
						<div class="tower-scp__account">
							<q-input
								aria-required="true"
								v-model="draft.username"
								:error="!!errorOf('username')"
								:error-message="errorOf('username')"
								class="tower-mono-input tw:flex-1 tw:min-w-0"
								hide-bottom-space
								label="Username"
								outlined
								@blur="touch('username')"
							/>
							<q-input
								aria-required="true"
								v-model.number="draft.port"
								:error="!!errorOf('port')"
								:error-message="errorOf('port')"
								class="tower-scp__port tower-mono-input"
								hide-bottom-space
								inputmode="numeric"
								label="Port"
								outlined
								type="number"
								@blur="touch('port')"
							/>
						</div>
					</div>
				</settings-section>

				<settings-section
					description="Configure how Tower authenticates with the server."
					title="Authentication"
				>
					<div
						aria-label="Authentication method"
						class="tower-scp__methods"
						role="radiogroup"
					>
						<q-radio
							v-model="draft.authType"
							color="accent"
							label="SSH key"
							val="key"
						/>
						<q-radio
							v-model="draft.authType"
							color="accent"
							label="Password"
							val="userpass"
						/>
					</div>
					<credential-field
						aria-required="true"
						v-if="draft.authType === 'key'"
						v-model="draft.key"
						:error="errorOf('key')"
						:configured="!!saved.keyConfigured"
						:unreadable="saved.keyState === 'unreadable'"
						hidden-text="Private key contents are hidden."
						label="SSH key"
						multiline
						noun="key"
						@blur="touch('key')"
					/>
					<credential-field
						aria-required="true"
						v-else
						v-model="draft.password"
						:error="errorOf('password')"
						:configured="!!saved.passwordConfigured"
						:unreadable="saved.passwordState === 'unreadable'"
						hidden-text="The password is hidden."
						label="Password"
						noun="password"
						@blur="touch('password')"
					/>
					<div
						v-if="otherCredentialKept"
						class="tower-settings-note tw:mt-0 tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-1"
					>
						<span v-if="otherCredentialRemoved"
							>The saved {{ otherCredentialName }} is removed when you
							save.</span
						>
						<span v-else
							>The saved {{ otherCredentialName }} is kept, but not used.</span
						>
						<q-btn
							:label="
								otherCredentialRemoved
									? `Keep the ${otherCredentialName}`
									: `Remove the ${otherCredentialName}`
							"
							class="tower-btn-secondary"
							flat
							no-caps
							padding="xs sm"
							@click="toggleOtherCredential"
						/>
					</div>

					<!-- Who the server is, not how Tower signs in -->
					<div class="tower-scp__subsection">
						<div class="tower-scp__subtitle">Server identity</div>
						<div class="tower-connection__description">
							Verify the identity of the remote SSH server.
						</div>
						<div class="tower-scp__identity">
							<field-help>
								<template #default="{ describedBy }">
									<q-input
										:aria-describedby="describedBy"
										v-model="draft.hostKey"
										class="tower-mono-input tw:flex-1 tw:min-w-0"
										hide-bottom-space
										label="Server key fingerprint (optional)"
										outlined
										spellcheck="false"
									/>
								</template>
								<template #help
									>Example:
									<code
										>SHA256:K7eRz9mP4vN8dTqYw2cZ6xQ2aLb0Fh3Js5Uv1Ww9Xy</code
									></template
								>
							</field-help>
							<q-btn
								v-if="saved.hostKey && draft.hostKey"
								class="tower-btn-destructive"
								flat
								label="Reset fingerprint"
								no-caps
								@click="askReset"
							/>
						</div>
						<div class="tower-scp__identity-note">
							<q-icon name="sym_o_info" size="1rem" />
							<span>{{ identityText }}</span>
						</div>
						<span v-if="identityPending" class="tower-pending tw:mt-0">{{
							identityPending
						}}</span>
					</div>

					<connection-test
						:key="selectedId ?? ''"
						:blocked-text="
							testBlocked
								? 'Complete the server and authentication fields to test the connection.'
								: undefined
						"
						:payload="testPayload"
						:relevant="[
							draft.host,
							draft.port,
							draft.username,
							draft.authType,
							draft.authType === 'key' ? draft.key : draft.password,
							draft.hostKey,
						]"
						:success-note="'No files were uploaded. Destination paths and upload permissions were not tested.'"
						:success-text="testSuccessText"
						description="Connects to the server over SFTP and signs in, checking the server key if a fingerprint is saved. Nothing is uploaded."
						type="SCP"
					/>
				</settings-section>

				<settings-section title="Uploads">
					<template #actions>
						<q-btn
							class="tw:bg-action"
							flat
							icon="sym_o_add"
							label="Add upload"
							no-caps
							@click="addUpload"
						/>
					</template>
					<div class="tower-scp__uploads-intro">
						<div class="tower-token-assignments__count">
							{{ uploadsText(activeUploads.length) }}
						</div>
						<div class="tower-connection__description">
							When a configuration with exactly these base values is saved,
							Tower renders the template for it and uploads the result to the
							destination path.
						</div>
					</div>

					<div
						v-if="uploads.length === 0"
						class="tower-token-assignments__empty"
					>
						<div class="tw:font-medium">No upload definitions configured.</div>
						<div class="tower-token-assignments__count">
							Add an upload to associate a configuration with a remote
							destination.
						</div>
					</div>
					<ul v-else aria-label="Uploads" class="tower-upload-list">
						<li
							v-for="upload of uploads"
							:key="upload.key"
							:class="{
								'tower-upload--removed': upload.removed,
								'tower-upload--open': expanded.has(upload.key),
							}"
							:data-upload="upload.key"
							class="tower-upload"
						>
							<div class="tower-upload__row">
								<q-btn
									:aria-controls="`tower-upload-${upload.key}`"
									:aria-expanded="expanded.has(upload.key) ? 'true' : 'false'"
									:aria-label="`${expanded.has(upload.key) ? 'Collapse' : 'Expand'} upload ${uploadName(upload)}`"
									:disable="upload.removed"
									:icon="
										expanded.has(upload.key)
											? 'sym_o_expand_more'
											: 'sym_o_chevron_right'
									"
									flat
									padding="xs"
									@click="toggle(upload.key)"
								/>
								<q-icon
									class="tower-upload__icon"
									name="sym_o_draft"
									size="1.125rem"
								/>
								<div class="tw:flex-1 tw:min-w-0">
									<div
										:class="{ 'tower-upload__path--empty': !upload.item.path }"
										class="tower-upload__path"
									>
										{{ upload.item.path || 'No destination path yet' }}
									</div>
									<div class="tower-upload__scope">
										{{ scopeText(upload.item) }}
									</div>
								</div>
								<span
									v-if="uploadShowsErrors(upload)"
									class="tower-upload__error"
								>
									<q-icon name="sym_o_error" size="1rem" />
									Incomplete
								</span>
								<span
									v-if="stateOf(upload) !== 'saved'"
									class="tower-pending tw:mt-0"
									>{{ UPLOAD_STATE[stateOf(upload)] }}</span
								>
								<q-btn
									v-if="upload.removed"
									:aria-label="`Keep the upload to ${uploadName(upload)}`"
									class="tower-btn-secondary"
									flat
									label="Keep"
									no-caps
									padding="xs sm"
									@click="upload.removed = false"
								/>
								<q-btn
									v-else
									:aria-label="`Remove upload to ${uploadName(upload)}`"
									class="tower-token-table__action"
									flat
									icon="sym_o_delete"
									padding="xs"
									@click="removeUpload(upload)"
								/>
							</div>

							<div
								v-if="expanded.has(upload.key) && !upload.removed"
								:id="`tower-upload-${upload.key}`"
								class="tower-upload__editor"
							>
								<div>
									<div class="tower-scp__subtitle">Configuration scope</div>
									<div class="tower-connection__description">
										For each base, choose a value, Any value (every value, also
										none) or Empty value only (configurations without a value).
									</div>
								</div>
								<div class="tower-upload__scope-fields">
									<q-select
										v-for="base of basesSt.getBases"
										:key="base._id ?? base.name"
										:label="base.name"
										:model-value="
											conditionOption(
												scopeOptions(base.name),
												conditionOf(upload.item, base.name),
											)
										"
										:options="scopeOptions(base.name)"
										hide-bottom-space
										option-label="label"
										outlined
										@update:model-value="
											setCondition(
												upload.item,
												base.name,
												($event as ConditionOption).condition,
											)
										"
									>
										<template #prepend>
											<q-icon
												:name="base.icon || 'sym_o_domain'"
												class="tower-token-table__icon"
												size="1rem"
											/>
										</template>
									</q-select>
								</div>
								<field-help>
									<template #default="{ describedBy }">
										<q-input
											:aria-describedby="describedBy"
											aria-required="true"
											v-model="upload.item.path"
											:data-path="upload.key"
											:error="!!errorOf(`${upload.key}:path`)"
											:error-message="errorOf(`${upload.key}:path`)"
											class="tower-mono-input"
											hide-bottom-space
											label="Destination path"
											outlined
											spellcheck="false"
											@blur="touch(`${upload.key}:path`)"
										/>
									</template>
									<template #help
										>The file on the server. It is replaced on every upload.
										Example: <code>/etc/app/config.json</code></template
									>
								</field-help>
								<field-help>
									<template #default="{ describedBy }">
										<q-select
											:aria-describedby="describedBy"
											aria-required="true"
											:error="!!errorOf(`${upload.key}:template`)"
											:error-message="errorOf(`${upload.key}:template`)"
											:model-value="upload.item.template?.id ?? null"
											:options="templates"
											class="tower-mono-input"
											emit-value
											hide-bottom-space
											label="Template"
											map-options
											option-label="url"
											option-value="_id"
											outlined
											@blur="touch(`${upload.key}:template`)"
											@update:model-value="setTemplate(upload, $event)"
										>
										</q-select>
									</template>
									<template #help>
										The response template of this endpoint is rendered for the
										configuration and written to the file.
										<router-link
											:to="{ name: 'EndpointsAndTemplates' }"
											class="tower-link"
											>Edit templates</router-link
										>
									</template>
								</field-help>
							</div>
						</li>
					</ul>
				</settings-section>

				<save-panel
					v-if="changeCount > 0 || saving"
					:blocked-text="saveBlockedText ?? ''"
					:change-count="isNew ? 0 : changeCount"
					:has-errors="problems.length > 0"
					:incomplete="!showSummary"
					:loading="saving"
					:save-enabled="changeCount > 0"
					class="tower-connection__save"
					context="Server connection"
					discardable
					@discard="discard"
					@save-clicked="save"
				/>
			</div>
		</section>
	</div>
</template>

<script lang="ts" setup>
import {
	hasSecret,
	SecretChange,
	secretChanged,
	withSecrets,
} from 'components/connections/credentials';
import FieldHelp from 'components/basic/fieldHelp.vue';
import { computed, nextTick, onMounted, reactive, Ref, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { navigationStore } from 'stores/navigation';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import { RestConfiguration } from 'pages/settings/types/restConfiguration';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import ValidationSummary from 'components/basic/validationSummary.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import UnsavedSwitchDialog from 'components/settings/unsavedSwitchDialog.vue';
import ConnectionTest from 'components/connections/connectionTest.vue';
import CredentialField from 'components/connections/credentialField.vue';
import {
	ConditionOption,
	conditionOf,
	conditionOption,
	conditionOptions,
	setCondition,
} from 'components/connections/configurationRules';

//====================================================
// Interfaces
//====================================================
interface ScpItem {
	path: string;
	template: { id: string; url: string } | null;
	[base: string]: unknown;
}

interface ScpConnection {
	_id?: string;
	system: string;
	enabled: boolean;
	authType: string;
	// Changes of the credentials: the saved ones are never sent to the browser
	key?: SecretChange;
	password?: SecretChange;
	keyConfigured?: boolean;
	passwordConfigured?: boolean;
	// Saved, but they cannot be decrypted
	keyState?: string;
	passwordState?: string;
	host: string;
	port: number;
	username: string;
	hostKey?: string | null;
	items: Array<ScpItem>;
}

interface Upload {
	key: string;
	item: ScpItem;
	saved: ScpItem | null;
	removed: boolean;
}

type UploadState = 'saved' | 'new' | 'modified' | 'removed';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const basesSt = basesStore();
const navigationSt = navigationStore();

const UPLOAD_STATE: Record<UploadState, string> = {
	saved: '',
	new: 'New upload',
	modified: 'Modified',
	removed: 'Removed when you save',
};

//====================================================
// Data
//====================================================
const connections: Ref<Array<ScpConnection>> = ref([]);
const models: Ref<Map<string, Array<string>>> = ref(new Map());
const templates: Ref<Array<RestConfiguration>> = ref([]);
const loading = ref(false);
const loadError = ref(false);
const saving = ref(false);
const search = ref('');

const selectedId: Ref<string | null> = ref(null);
const saved: Ref<ScpConnection | null> = ref(null);
const draft: Ref<ScpConnection | null> = ref(null);
const uploads: Ref<Array<Upload>> = ref([]);
const expanded: Ref<Set<string>> = ref(new Set());
const touched: Ref<Set<string>> = ref(new Set());
const showErrors = ref(false);
let uploadKey = 0;

const detailOpen = ref(false);
const switchDialog = ref(false);
const pendingId: Ref<string | null> = ref(null);
const formArea: Ref<HTMLElement | null> = ref(null);

const confirm = reactive({
	open: false,
	title: '',
	lines: [] as Array<string>,
	action: '',
	run: () => {},
});

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await load();
});

//====================================================
// Computed
//====================================================
const narrow = computed(() => $q.screen.width < 1100);

const isNew = computed(() => selectedId.value === 'new');

const countText = computed(() =>
	connections.value.length === 1
		? '1 server'
		: `${connections.value.length} servers`,
);

const shownConnections = computed(() => {
	const text = search.value.trim().toLowerCase();
	if (!text) {
		return connections.value;
	}
	return connections.value.filter((el) =>
		[el.host, el.username, `${el.port}`].some((value) =>
			`${value ?? ''}`.toLowerCase().includes(text),
		),
	);
});

const pendingTitle = computed(() => {
	if (pendingId.value === 'new') {
		return 'a new connection';
	}
	const next = connections.value.find((el) => el._id === pendingId.value);
	return next ? titleOf(next) : 'another connection';
});

const activeUploads = computed(() => uploads.value.filter((el) => !el.removed));

const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '');

// Any value (null) and an empty value only (missing) are different
const sameCondition = (a: ScpItem, b: ScpItem, base: string) => {
	const x = conditionOf(a, base);
	const y = conditionOf(b, base);
	return (
		x.kind === y.kind &&
		(x.kind !== 'value' || x.value === (y as { value: string }).value)
	);
};

const itemSame = (a: ScpItem, b: ScpItem) =>
	same(a.path, b.path) &&
	same(a.template?.id, b.template?.id) &&
	basesSt.getBases.every((base) => sameCondition(a, b, base.name));

const stateOf = (upload: Upload): UploadState => {
	if (upload.removed) {
		return 'removed';
	}
	if (!upload.saved) {
		return 'new';
	}
	return itemSame(upload.item, upload.saved) ? 'saved' : 'modified';
};

const changeCount = computed(() => {
	const now = draft.value;
	const then = saved.value;
	if (!now || !then) {
		return 0;
	}
	if (isNew.value) {
		return 1;
	}
	return (
		[
			!same(now.host, then.host),
			!same(now.username, then.username),
			Number(now.port) !== Number(then.port),
			now.authType !== then.authType,
			secretChanged(now.key),
			secretChanged(now.password),
			!same(now.hostKey, then.hostKey),
		].filter(Boolean).length +
		uploads.value.filter((el) => stateOf(el) !== 'saved').length
	);
});

// Field errors, by field; upload fields are "<upload key>:<field>"
const errors = computed(() => {
	const result = new Map<string, string>();
	const now = draft.value;
	if (!now) {
		return result;
	}
	if (!now.host) {
		result.set('host', "Host can't be empty");
	} else if (
		connections.value.some(
			(el) =>
				el._id !== now._id &&
				el.host === now.host &&
				el.username === now.username,
		)
	) {
		result.set('host', 'Connection with this username and host exists already');
	}
	if (!now.username) {
		result.set('username', "Username can't be empty");
	}
	if (!now.port && now.port !== 0) {
		result.set('port', "Port can't be empty");
	}
	if (now.authType === 'key' && !hasSecret(now.keyConfigured, now.key)) {
		result.set('key', "SSH key can't be empty");
	}
	if (
		now.authType === 'userpass' &&
		!hasSecret(now.passwordConfigured, now.password)
	) {
		result.set('password', "Password can't be empty");
	}
	for (const upload of activeUploads.value) {
		if (!upload.item.template?.id) {
			result.set(`${upload.key}:template`, "Template can't be empty");
		}
		if (!upload.item.path) {
			result.set(`${upload.key}:path`, "Path can't be empty");
		}
	}
	return result;
});

const problems = computed(() => {
	const list: Array<string> = [];
	for (const [field, message] of errors.value) {
		const upload = uploads.value.find((el) => field.startsWith(`${el.key}:`));
		const text = upload ? `Upload ${uploadName(upload)}: ${message}` : message;
		if (!list.includes(text)) {
			list.push(text);
		}
	}
	// An empty list is not saved by the backend, so the last upload would stay
	if (
		!isNew.value &&
		(saved.value?.items.length ?? 0) > 0 &&
		activeUploads.value.length === 0
	) {
		list.push(
			'The last upload cannot be removed. Delete the connection instead.',
		);
	}
	return list;
});

const showSummary = computed(
	() =>
		problems.value.length > 0 && (showErrors.value || touched.value.size > 0),
);

const saveBlockedText = computed(() => {
	if (problems.value.length === 0) {
		return undefined;
	}
	if (!showSummary.value) {
		return 'Complete the required connection details.';
	}
	return problems.value.length === 1
		? problems.value[0]
		: `${problems.value.length} problems to fix`;
});

const otherCredentialKept = computed(() => {
	const then = saved.value;
	if (!then || !draft.value) {
		return false;
	}
	return draft.value.authType === 'key'
		? !!then.passwordConfigured
		: !!then.keyConfigured;
});

const otherCredentialName = computed(() =>
	draft.value?.authType === 'key' ? 'password' : 'SSH key',
);

const otherCredentialRemoved = computed(() =>
	draft.value?.authType === 'key'
		? draft.value.password === null
		: draft.value?.key === null,
);

const addressChanged = computed(
	() =>
		!!draft.value &&
		!!saved.value &&
		(!same(draft.value.host, saved.value.host) ||
			Number(draft.value.port) !== Number(saved.value.port)),
);

const identityText = computed(() => {
	if (draft.value?.hostKey) {
		return 'Tower checks the server against this fingerprint on every upload and connection test, and stops if it differs.';
	}
	return 'No server fingerprint configured. Tower saves the server fingerprint during the first upload and checks the server against it afterwards. Verify the server identity before trusting a new fingerprint.';
});

const identityPending = computed(() => {
	const now = draft.value;
	const then = saved.value;
	if (!now || !then || isNew.value) {
		return '';
	}
	if (then.hostKey && !now.hostKey) {
		return 'Fingerprint reset when you save';
	}
	if (!same(now.hostKey, then.hostKey)) {
		return 'Fingerprint changed';
	}
	if (then.hostKey && addressChanged.value) {
		return 'The saved fingerprint is cleared when you save, because the host or port changed';
	}
	return '';
});

const testBlocked = computed(() => {
	const now = draft.value;
	return (
		!now ||
		!now.host ||
		!now.username ||
		!(now.authType === 'key'
			? hasSecret(now.keyConfigured, now.key)
			: hasSecret(now.passwordConfigured, now.password))
	);
});

// Without a new credential, the backend tests with the saved one
const testPayload = computed(() => ({
	...withSecrets(draft.value ?? {}, ['key', 'password']),
	port: Number(draft.value?.port) || 22,
	items: [],
}));

const testSuccessText = computed(() =>
	draft.value?.hostKey
		? 'Tower connected over SFTP, signed in, and the server key matched the saved fingerprint.'
		: 'Tower connected over SFTP and signed in. No fingerprint is saved, so the server identity was not checked.',
);

//====================================================
// Methods
//====================================================
const titleOf = (connection: ScpConnection | null) =>
	connection?.host || 'New connection';

const uploadsText = (count: number) =>
	count === 1 ? '1 upload definition' : `${count} upload definitions`;

const metaOf = (connection: ScpConnection | null, count: number) => {
	const parts = [
		connection?.username || 'No username',
		`Port ${connection?.port ?? 22}`,
	];
	if (connection?._id) {
		parts.push(count === 1 ? '1 upload' : `${count} uploads`);
	}
	return parts.join(' · ');
};

const scopeText = (item: ScpItem) =>
	basesSt.getBases
		.map((base) => {
			const condition = conditionOf(item, base.name);
			const text =
				condition.kind === 'value'
					? condition.value
					: condition.kind === 'any'
						? 'Any value'
						: 'Empty value only';
			return `${base.name}: ${text}`;
		})
		.join(' · ');

const scopeOptions = (base: string) =>
	conditionOptions(models.value.get(base) ?? []);

const uploadName = (upload: Upload) => upload.item.path || 'new upload';

const errorOf = (field: string) =>
	showErrors.value || touched.value.has(field)
		? (errors.value.get(field) ?? '')
		: '';

const touch = (field: string) => {
	touched.value = new Set(touched.value).add(field);
};

const copyItem = (item: ScpItem): ScpItem => ({
	...item,
	template: item.template
		? { id: item.template.id, url: item.template.url }
		: null,
});

const load = async () => {
	loading.value = true;
	loadError.value = false;
	try {
		const filter = { where: { system: 'SCP' } };
		const [list, modelList, templateList] = await Promise.all([
			towerAxios.get(`/connections?filter=${JSON.stringify(filter)}`),
			towerAxios.get(
				`/configurationModels?filter=${JSON.stringify({ order: 'name ASC' })}`,
			),
			towerAxios.get('/restConfigurations'),
		]);
		connections.value = (list.data as Array<ScpConnection>).map((el) => ({
			...el,
			port: el.port ?? 22,
			items: (el.items ?? []).map(copyItem),
		}));
		const map = new Map<string, Array<string>>();
		for (const model of modelList.data as Array<ConfigurationModel>) {
			map.set(model.base, [...(map.get(model.base) ?? []), model.name]);
		}
		models.value = map;
		templates.value = templateList.data;
	} catch (e) {
		loadError.value = true;
	}
	loading.value = false;
};

const select = (id: string) => {
	selectedId.value = id;
	detailOpen.value = true;
	touched.value = new Set();
	showErrors.value = id !== 'new';
	const found =
		id === 'new'
			? {
					system: 'SCP',
					enabled: true,
					authType: 'key',
					host: '',
					port: 22,
					username: '',
					hostKey: '',
					items: [],
				}
			: connections.value.find((el) => el._id === id);
	if (!found) {
		saved.value = null;
		draft.value = null;
		uploads.value = [];
		return;
	}
	saved.value = { ...found, items: found.items.map(copyItem) };
	draft.value = { ...found, items: [] };
	uploads.value = found.items.map((item) => ({
		key: `u${++uploadKey}`,
		item: copyItem(item),
		saved: copyItem(item),
		removed: false,
	}));
	const first = uploads.value[0];
	expanded.value = new Set(
		uploads.value.length === 1 && first ? [first.key] : [],
	);
	if (id === 'new') {
		void nextTick(() =>
			formArea.value?.querySelector<HTMLInputElement>('input')?.focus(),
		);
	}
};

const requestSelect = (id: string) => {
	if (id === selectedId.value) {
		detailOpen.value = true;
		return;
	}
	if (changeCount.value > 0) {
		pendingId.value = id;
		switchDialog.value = true;
		return;
	}
	select(id);
};

const confirmSwitch = () => {
	if (pendingId.value) {
		select(pendingId.value);
	}
	pendingId.value = null;
};

const saveAndSwitch = async () => {
	const next = pendingId.value;
	pendingId.value = null;
	if ((await save()) && next) {
		select(next);
	}
};

const toggle = (key: string) => {
	const next = new Set(expanded.value);
	if (next.has(key)) {
		next.delete(key);
	} else {
		next.add(key);
	}
	expanded.value = next;
};

const toggleOtherCredential = () => {
	const now = draft.value;
	if (!now) {
		return;
	}
	const field = now.authType === 'key' ? 'password' : 'key';
	now[field] = now[field] === null ? undefined : null;
};

const addUpload = async () => {
	const item: ScpItem = { path: '', template: null };
	for (const base of basesSt.getBases) {
		item[base.name] = null;
	}
	const upload: Upload = {
		key: `u${++uploadKey}`,
		item,
		saved: null,
		removed: false,
	};
	uploads.value = [...uploads.value, upload];
	expanded.value = new Set(expanded.value).add(upload.key);
	await nextTick();
	document
		.querySelector<HTMLElement>(`[data-upload="${upload.key}"] .q-select`)
		?.scrollIntoView({ block: 'nearest' });
	document
		.querySelector<HTMLElement>(
			`[data-upload="${upload.key}"] .tower-upload__editor input`,
		)
		?.focus();
};

// A saved upload stays until saving; a new one just goes
const removeUpload = (upload: Upload) => {
	if (upload.saved) {
		upload.removed = true;
	} else {
		uploads.value = uploads.value.filter((el) => el !== upload);
	}
};

const setTemplate = (upload: Upload, id: string | null) => {
	const template = templates.value.find((el) => el._id === id);
	upload.item.template = template
		? { id: `${template._id}`, url: template.url }
		: null;
};

const revealProblems = () => {
	showErrors.value = true;
	const next = new Set(expanded.value);
	for (const upload of activeUploads.value) {
		if (uploadErrors(upload).length > 0) {
			next.add(upload.key);
		}
	}
	expanded.value = next;
};

// A new upload is incomplete, not wrong, until it is touched
const uploadShowsErrors = (upload: Upload) =>
	!upload.removed && uploadErrors(upload).some((key) => !!errorOf(key));

const uploadErrors = (upload: Upload) =>
	[...errors.value.keys()].filter((key) => key.startsWith(`${upload.key}:`));

const discard = () => {
	if (isNew.value) {
		selectedId.value = null;
		saved.value = null;
		draft.value = null;
		uploads.value = [];
		detailOpen.value = false;
		return;
	}
	if (selectedId.value) {
		select(selectedId.value);
	}
};

const save = async (): Promise<boolean> => {
	const now = draft.value;
	if (!now || saving.value || problems.value.length > 0) {
		return false;
	}
	saving.value = true;
	const snapshot = {
		...withSecrets(now, ['key', 'password']),
		port: Number(now.port),
		items: activeUploads.value.map((el) => copyItem(el.item)),
	};
	try {
		const response = await towerAxios.patch('/connections', snapshot);
		const id = `${response.data?._id ?? now._id ?? ''}`;
		await load();
		select(id);
		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'Connection saved successfully',
		});
		saving.value = false;
		return true;
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving connection',
		});
	}
	saving.value = false;
	return false;
};

const askDelete = () => {
	const now = draft.value;
	if (!now) {
		return;
	}
	if (isNew.value) {
		discard();
		return;
	}
	const count = saved.value?.items.length ?? 0;
	Object.assign(confirm, {
		open: true,
		title: `Delete ${now.host}?`,
		lines: [
			`This deletes the connection of ${saved.value?.username} to ${saved.value?.host}, port ${saved.value?.port}, and its ${uploadsText(count)}, right away.`,
			'Files already uploaded stay on the server, and the account on it is not changed.',
		],
		action: 'Delete connection',
		run: deleteConnection,
	});
};

const deleteConnection = async () => {
	const id = saved.value?._id;
	if (!id) {
		return;
	}
	try {
		await towerAxios.delete(`/connections/${id}`);
		selectedId.value = null;
		saved.value = null;
		draft.value = null;
		uploads.value = [];
		detailOpen.value = false;
		await load();
		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'Connection removed successfully',
		});
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error deleting connection',
		});
	}
};

const askReset = () => {
	Object.assign(confirm, {
		open: true,
		title: 'Reset server fingerprint?',
		lines: [
			`This removes the saved fingerprint used to verify the identity of ${draft.value?.host}. The reset is saved with your other changes, and Tower saves a new fingerprint during the next upload.`,
			"Only reset the fingerprint when you have verified that the server's identity has legitimately changed. The server's key and the sign-in details are not changed.",
		],
		action: 'Reset fingerprint',
		run: () => {
			if (draft.value) {
				draft.value.hostKey = '';
			}
		},
	});
};

//====================================================
// Watch
//====================================================
watch(
	() => changeCount.value > 0,
	(changed) => {
		if (changed) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>
