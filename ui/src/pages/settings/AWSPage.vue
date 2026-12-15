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

		<q-dialog v-model="deleteDialog">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Delete {{ titleOf(saved) }}?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-2">
					<div>
						This deletes the connection to region {{ saved?.region }} using
						{{ credentialText(saved).toLowerCase() }}, and its
						{{ rulesText(saved?.items.length ?? 0) }}, right away.
					</div>
					<div>
						AWS SM variables of the configurations it served get no value until
						another connection matches them. Credentials, roles and secrets in
						AWS are not changed.
					</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" no-caps />
					<q-btn
						v-close-popup
						class="tower-btn-destructive"
						flat
						label="Delete connection"
						no-caps
						@click="deleteConnection"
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
			empty-icon="sym_o_cloud"
			empty-text="Add a connection to read AWS SM variables from Secrets Manager."
			empty-title="No AWS Secrets Manager connections configured."
			search-label="Find connection"
			title="Connections"
			@add="requestSelect('new')"
			@retry="load"
		>
			<settings-entity-item
				v-if="selectedId === 'new'"
				:active="true"
				:meta="metaOf(draft, null)"
				:name="draft?.region || 'New connection'"
				icon="sym_o_cloud"
			>
				<span class="tower-pending tw:mt-0">New</span>
			</settings-entity-item>
			<settings-entity-item
				v-for="connection of shownConnections"
				:key="connection._id ?? ''"
				:active="connection._id === selectedId"
				:meta="metaOf(connection, connection.items.length)"
				:name="connection.region || 'No region'"
				icon="sym_o_cloud"
				@select="requestSelect(connection._id ?? '')"
			>
				<span
					v-if="connection._id === selectedId && changeCount > 0"
					class="tower-pending tw:mt-0"
					>Modified</span
				>
			</settings-entity-item>
		</settings-entity-list>

		<!-- The chosen connection -->
		<section
			v-show="!narrow || detailOpen"
			aria-label="AWS Secrets Manager connection"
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
				icon="sym_o_cloud"
				title="Select a connection to view and manage its credentials and configuration rules."
			/>
			<div v-else ref="formArea" class="tower-scp">
				<header class="tower-entity-header">
					<span class="tower-entity-header__avatar">
						<q-icon aria-hidden="true" name="sym_o_cloud" size="1.5rem" />
					</span>
					<div class="tw:flex-1 tw:min-w-0">
						<div
							class="tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-1"
						>
							<h2 class="tower-entity-header__name">{{ titleOf(draft) }}</h2>
							<span v-if="isNew" class="tower-pending tw:mt-0"
								>New connection, not saved yet</span
							>
						</div>
						<div class="tower-entity-header__meta">
							AWS Secrets Manager · {{ credentialText(draft) }}
						</div>
					</div>
					<q-btn
						:aria-label="
							isNew ? 'Remove the new connection' : `Delete ${titleOf(saved)}`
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
					@reveal="showErrors = true"
				/>

				<settings-section
					description="Configure the AWS region and access credentials used to retrieve secrets."
					title="Credentials"
				>
					<div class="tower-connection-fields">
						<tower-select
							aria-required="true"
							v-model="draft.region"
							:error="!!errorOf('region')"
							:error-message="errorOf('region')"
							:options="REGIONS"
							hide-bottom-space
							label="AWS region"
							outlined
							@blur="touch('region')"
						/>
					</div>

					<div
						aria-label="Authentication method"
						class="tower-scp__methods"
						role="radiogroup"
					>
						<q-radio
							v-for="method of METHODS"
							:key="method.value"
							v-model="draft.authType"
							:label="method.label"
							:val="method.value"
						/>
					</div>

					<div
						v-if="draft.authType === 'accessKey'"
						class="tower-connection-fields"
					>
						<q-input
							aria-required="true"
							v-model="draft.accessKeyId"
							:error="!!errorOf('accessKeyId')"
							:error-message="errorOf('accessKeyId')"
							autocomplete="off"
							class="tower-mono-input"
							hide-bottom-space
							label="Access key ID"
							outlined
							spellcheck="false"
							@blur="touch('accessKeyId')"
						/>
						<credential-field
							aria-required="true"
							v-model="draft.secretAccessKey"
							:error="errorOf('secretAccessKey')"
							:configured="!!saved.secretAccessKeyConfigured"
							:unreadable="saved.secretAccessKeyState === 'unreadable'"
							hidden-text="The credential is hidden."
							label="Secret access key"
							noun="key"
							@blur="touch('secretAccessKey')"
						/>
						<div v-if="secretKept" class="tower-settings-note tw:mt-0">
							The access key ID changed, but the saved secret access key is
							kept. Replace it too if it belongs to the previous access key.
						</div>
					</div>

					<div
						v-else-if="draft.authType === 'webIdentity'"
						class="tower-connection-fields"
					>
						<field-help>
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									aria-required="true"
									v-model="draft.roleArn"
									:error="!!errorOf('roleArn')"
									:error-message="errorOf('roleArn')"
									autocomplete="off"
									class="tower-mono-input"
									hide-bottom-space
									label="Role ARN"
									outlined
									spellcheck="false"
									@blur="touch('roleArn')"
								/>
							</template>
							<template #help
								>Example:
								<code>arn:aws:iam::123456789012:role/name</code></template
							>
						</field-help>
						<field-help>
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									v-model="draft.webIdentityTokenFile"
									autocomplete="off"
									class="tower-mono-input"
									hide-bottom-space
									label="Web identity token file (optional)"
									outlined
									spellcheck="false"
								/>
							</template>
							<template #help
								>A file on the Tower server. Leave empty to use the file named
								by <code>AWS_WEB_IDENTITY_TOKEN_FILE</code>. Example:
								<code
									>/var/run/secrets/eks.amazonaws.com/serviceaccount/token</code
								></template
							>
						</field-help>
						<field-help>
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									v-model="draft.roleSessionName"
									autocomplete="off"
									class="tower-mono-input"
									hide-bottom-space
									label="Role session name (optional)"
									outlined
									spellcheck="false"
								/>
							</template>
							<template #help
								>Shown in AWS CloudTrail. Leave empty to use
								<code>tower</code>.</template
							>
						</field-help>
						<div class="tower-scp__identity-note">
							<q-icon name="sym_o_info" size="1rem" />
							<span
								>Tower reads the OIDC token from the file and exchanges it with
								AWS STS for temporary credentials of the role. The role must
								trust the identity provider that issued the token.</span
							>
						</div>
					</div>

					<div v-else class="tower-scp__identity-note">
						<q-icon name="sym_o_info" size="1rem" />
						<span
							>Tower uses the AWS credentials of the environment it runs in:
							environment variables, the shared credentials file, an EKS service
							account role or Pod Identity, or the instance role. Every
							connection with this method uses the same credentials.</span
						>
					</div>

					<div v-if="accessKeyKept" class="tower-settings-note tw:mt-0">
						The saved access key is kept, but not used.
					</div>

					<div>
						<connection-test
							:key="selectedId ?? ''"
							:blocked-text="
								testBlocked
									? 'Complete the required credential fields to test the connection.'
									: undefined
							"
							:payload="testPayload"
							:relevant="[
								draft.region,
								draft.authType,
								draft.accessKeyId,
								draft.secretAccessKey,
								draft.roleArn,
								draft.webIdentityTokenFile,
								draft.roleSessionName,
							]"
							:success-text="testSuccessText"
							description="Send a test secret request using the configured AWS credentials."
							success-title="Connection test successful"
							type="AWSConnection"
						/>
						<div class="tower-scp__identity-note tw:mt-2">
							<q-icon name="sym_o_info" size="1rem" />
							<span
								>The test requests a non-existent secret. Access to actual
								secrets is not verified.</span
							>
						</div>
					</div>
				</settings-section>

				<connection-rules
					ref="rulesSection"
					v-model:rules="rules"
					:bases="basesSt.getBases"
					:item-options="{ secretPrefixes: 'secret names or ARNs' }"
					:models="models"
					description="Define which configurations use this AWS Secrets Manager connection."
					variables="AWS SM"
				/>

				<save-panel
					v-if="changeCount > 0 || saving"
					:blocked-text="saveBlockedText ?? ''"
					:change-count="isNew ? 0 : changeCount"
					:has-errors="problems.length > 0"
					:incomplete="!showSummary"
					:loading="saving"
					:save-enabled="changeCount > 0"
					:context="`Connection ${titleOf(draft)}`"
					class="tower-connection__save"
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
} from 'components/connections/credentials';
import FieldHelp from 'components/basic/fieldHelp.vue';
import { computed } from 'vue';
import TowerSelect from 'components/basic/towerSelect.vue';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import ValidationSummary from 'components/basic/validationSummary.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import UnsavedSwitchDialog from 'components/settings/unsavedSwitchDialog.vue';
import ConnectionTest from 'components/connections/connectionTest.vue';
import CredentialField from 'components/connections/credentialField.vue';
import ConnectionRules from 'components/connections/connectionRules.vue';
import { RuleItem } from 'components/connections/configurationRules';
import {
	rulesText,
	same,
	shortId,
	useRuleConnections,
} from 'components/connections/useRuleConnections';

//====================================================
// Interfaces
//====================================================
interface AWSConnection {
	_id?: string;
	system: string;
	enabled: boolean;
	region: string;
	authType: string;
	// The change of the key: the saved one is never sent to the browser
	secretAccessKey?: SecretChange;
	secretAccessKeyConfigured?: boolean;
	// Saved, but it cannot be decrypted
	secretAccessKeyState?: string;
	accessKeyId: string;
	roleArn?: string;
	webIdentityTokenFile?: string;
	roleSessionName?: string;
	items: Array<RuleItem>;
}

//====================================================
// Const
//====================================================
const METHODS = [
	{ value: 'accessKey', label: 'Access key' },
	{ value: 'webIdentity', label: 'OIDC web identity' },
	{ value: 'environment', label: 'Environment credentials' },
];

const ROLE_ARN = /^arn:aws[a-z-]*:iam::\d{12}:role\/.+/;

const REGIONS = [
	'us-east-2',
	'us-east-1',
	'us-west-1',
	'us-west-2',
	'af-south-1',
	'ap-east-1',
	'ap-south-2',
	'ap-southeast-3',
	'ap-southeast-4',
	'ap-south-1',
	'ap-northeast-3',
	'ap-northeast-2',
	'ap-southeast-1',
	'ap-southeast-2',
	'ap-northeast-1',
	'ca-central-1',
	'eu-central-1',
	'eu-west-1',
	'eu-west-2',
	'eu-south-1',
	'eu-west-3',
	'eu-south-2',
	'eu-north-1',
	'eu-central-2',
	'il-central-1',
	'me-south-1',
	'me-central-1',
	'sa-east-1',
	'us-gov-east-1',
	'us-gov-west-1',
];

//====================================================
// Methods
//====================================================
const titleOf = (connection: AWSConnection | null) =>
	connection?.region || 'New connection';

const shortKey = (id: string | undefined) => shortId(id) || 'not set';

// How a connection signs in, without its secrets
const credentialText = (connection: AWSConnection | null) => {
	if (connection?.authType === 'webIdentity') {
		const role = connection.roleArn?.split('/').pop();
		return role ? `Role ${role}` : 'No role';
	}
	if (connection?.authType === 'environment') {
		return 'Environment credentials';
	}
	return connection?.accessKeyId
		? `Access key ${shortKey(connection.accessKeyId)}`
		: 'No access key';
};

const metaOf = (connection: AWSConnection | null, count: number | null) => {
	const parts = [credentialText(connection)];
	if (count !== null) {
		parts.push(rulesText(count));
	}
	return parts.join(' · ');
};

//====================================================
// Editing
//====================================================
const {
	basesSt,
	connections,
	models,
	loading,
	loadError,
	saving,
	search,
	selectedId,
	saved,
	draft,
	rules,
	rulesSection,
	showErrors,
	detailOpen,
	switchDialog,
	deleteDialog,
	formArea,
	narrow,
	isNew,
	countText,
	shownConnections,
	pendingTitle,
	changeCount,
	problems,
	showSummary,
	saveBlockedText,
	errorOf,
	touch,
	load,
	requestSelect,
	confirmSwitch,
	saveAndSwitch,
	discard,
	save,
	askDelete,
	deleteConnection,
} = useRuleConnections<AWSConnection>({
	system: 'AWSConnection',
	blank: () => ({
		system: 'AWSConnection',
		enabled: true,
		region: '',
		authType: 'accessKey',
		accessKeyId: '',
		roleArn: '',
		webIdentityTokenFile: '',
		roleSessionName: '',
		items: [],
	}),
	secrets: ['secretAccessKey'],
	normalize: (el) => ({ ...el, authType: el.authType || 'accessKey' }),
	changes: (now, then) =>
		[
			!same(now.region, then.region),
			now.authType !== then.authType,
			!same(now.accessKeyId, then.accessKeyId),
			secretChanged(now.secretAccessKey),
			!same(now.roleArn, then.roleArn),
			!same(now.webIdentityTokenFile, then.webIdentityTokenFile),
			!same(now.roleSessionName, then.roleSessionName),
		].filter(Boolean).length,
	errors: (now) => {
		const result = new Map<string, string>();
		if (!now.region) {
			result.set('region', "AWS region can't be empty");
		}
		if (now.authType === 'accessKey') {
			if (!now.accessKeyId) {
				result.set('accessKeyId', "Access key ID can't be empty");
			}
			if (!hasSecret(now.secretAccessKeyConfigured, now.secretAccessKey)) {
				result.set('secretAccessKey', "Secret access key can't be empty");
			}
		}
		if (now.authType === 'webIdentity') {
			if (!now.roleArn) {
				result.set('roleArn', "Role ARN can't be empty");
			} else if (!ROLE_ARN.test(now.roleArn)) {
				result.set(
					'roleArn',
					'Enter a role ARN, such as arn:aws:iam::123456789012:role/name',
				);
			}
		}
		return result;
	},
	title: titleOf,
	// The secret access key is never searched
	searchable: (el) => [el.region, el.accessKeyId, el.roleArn],
	incompleteText: 'Complete the required credential fields.',
});

//====================================================
// Computed
//====================================================
const secretKept = computed(
	() =>
		!isNew.value &&
		!!saved.value &&
		!!draft.value &&
		!same(draft.value.accessKeyId, saved.value.accessKeyId) &&
		!secretChanged(draft.value.secretAccessKey) &&
		!!saved.value.secretAccessKeyConfigured,
);

// The access key of another method is kept by the backend
const accessKeyKept = computed(
	() =>
		!!draft.value &&
		draft.value.authType !== 'accessKey' &&
		!!saved.value?.secretAccessKeyConfigured,
);

const testBlocked = computed(() => {
	const now = draft.value;
	if (!now?.region) {
		return true;
	}
	if (now.authType === 'accessKey') {
		return (
			!now.accessKeyId ||
			!hasSecret(now.secretAccessKeyConfigured, now.secretAccessKey)
		);
	}
	return now.authType === 'webIdentity' && !now.roleArn;
});

// Without a new key, the backend tests with the saved one of this connection
const testPayload = computed(() => ({
	...(draft.value?._id ? { _id: draft.value._id } : {}),
	system: 'AWSConnection',
	region: draft.value?.region,
	authType: draft.value?.authType,
	accessKeyId: draft.value?.accessKeyId,
	...(draft.value?.secretAccessKey
		? { secretAccessKey: draft.value.secretAccessKey }
		: {}),
	roleArn: draft.value?.roleArn,
	webIdentityTokenFile: draft.value?.webIdentityTokenFile,
	roleSessionName: draft.value?.roleSessionName,
}));

const testSuccessText = computed(() => {
	if (draft.value?.authType === 'webIdentity') {
		return 'AWS STS issued temporary credentials for the role, and AWS Secrets Manager returned an expected response to the test request.';
	}
	if (draft.value?.authType === 'environment') {
		return "AWS Secrets Manager returned an expected response to a request with the credentials of Tower's environment.";
	}
	return 'AWS Secrets Manager returned an expected response to the test request.';
});
</script>
