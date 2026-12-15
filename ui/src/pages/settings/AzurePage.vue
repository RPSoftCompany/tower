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
						This deletes the connection to {{ saved?.url }} as
						{{ identityText(saved).toLowerCase() }}, and its
						{{ rulesText(saved?.items.length ?? 0) }}, right away.
					</div>
					<div>
						AZURE keyVault variables of the configurations it served get no
						value until another connection matches them. The Key Vault, its
						secrets and the Microsoft Entra application are not changed.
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
			empty-icon="sym_o_key"
			empty-text="Add a connection to read AZURE keyVault variables from a Key Vault."
			empty-title="No Azure Key Vault connections configured."
			search-label="Find connection"
			title="Connections"
			@add="requestSelect('new')"
			@retry="load"
		>
			<settings-entity-item
				v-if="selectedId === 'new'"
				:active="true"
				:meta="metaOf(draft, null)"
				:name="draft?.vaultName || 'New connection'"
				icon="sym_o_key"
			>
				<span class="tower-pending tw:mt-0">New</span>
			</settings-entity-item>
			<settings-entity-item
				v-for="connection of shownConnections"
				:key="connection._id ?? ''"
				:active="connection._id === selectedId"
				:meta="metaOf(connection, connection.items.length)"
				:name="titleOf(connection)"
				icon="sym_o_key"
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
			aria-label="Azure Key Vault connection"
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
				icon="sym_o_key"
				title="Select a connection to view and manage its Key Vault details, credentials and configuration rules."
			/>
			<div v-else ref="formArea" class="tower-scp">
				<header class="tower-entity-header">
					<span class="tower-entity-header__avatar">
						<q-icon aria-hidden="true" name="sym_o_key" size="1.5rem" />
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
							Azure Key Vault · {{ identityText(draft) }}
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
					description="Identify the Azure Key Vault used to retrieve secrets."
					title="Key Vault details"
				>
					<div class="tower-kv__resource">
						<q-input
							aria-required="true"
							v-model="draft.vaultName"
							:error="!!errorOf('vaultName')"
							:error-message="errorOf('vaultName')"
							autocomplete="off"
							class="tower-mono-input tower-kv__name"
							hide-bottom-space
							label="Key Vault name"
							outlined
							spellcheck="false"
							@blur="touch('vaultName')"
						/>
						<field-help class="tower-kv__url">
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									aria-required="true"
									v-model="draft.url"
									:error="!!errorOf('url')"
									:error-message="errorOf('url')"
									autocomplete="off"
									class="tower-mono-input"
									hide-bottom-space
									label="Key Vault URL"
									outlined
									spellcheck="false"
									@blur="touch('url')"
								/>
							</template>
							<template #help
								>The endpoint Tower uses to access this Key Vault. Example:
								<code>https://name.vault.azure.net</code></template
							>
						</field-help>
					</div>
					<div v-if="standardUrl" class="tower-kv__generate">
						<span class="tower-settings-note tw:mt-0">
							Public Azure cloud: {{ standardUrl }}
						</span>
						<q-btn
							:aria-label="`Set the Key Vault URL to ${standardUrl}`"
							:label="draft.url ? 'Use standard URL' : 'Generate standard URL'"
							class="tower-btn-secondary"
							flat
							icon="sym_o_link"
							no-caps
							@click="draft.url = standardUrl"
						/>
					</div>
				</settings-section>

				<settings-section
					description="Configure the Microsoft Entra application Tower uses to authenticate."
					title="Application credentials"
				>
					<div class="tower-kv__pair">
						<q-input
							aria-required="true"
							v-model="draft.tenantId"
							:error="!!errorOf('tenantId')"
							:error-message="errorOf('tenantId')"
							autocomplete="off"
							class="tower-mono-input"
							hide-bottom-space
							label="Directory (tenant) ID"
							outlined
							spellcheck="false"
							@blur="touch('tenantId')"
						/>
						<q-input
							aria-required="true"
							v-model="draft.clientId"
							:error="!!errorOf('clientId')"
							:error-message="errorOf('clientId')"
							autocomplete="off"
							class="tower-mono-input"
							hide-bottom-space
							label="Application (client) ID"
							outlined
							spellcheck="false"
							@blur="touch('clientId')"
						/>
					</div>
					<field-help
						:text="
							saved.clientSecretConfigured
								? undefined
								: 'Use the client secret value, not its identifier.'
						"
					>
						<template #default="{ describedBy }">
							<credential-field
								:aria-describedby="describedBy"
								aria-required="true"
								v-model="draft.clientSecret"
								:error="errorOf('clientSecret')"
								:configured="!!saved.clientSecretConfigured"
								:unreadable="saved.clientSecretState === 'unreadable'"
								hidden-text="The credential is hidden."
								label="Client secret"
								noun="secret"
								@blur="touch('clientSecret')"
							/>
						</template>
					</field-help>
					<div v-if="secretKept" class="tower-settings-note tw:mt-0">
						The application changed, but the saved client secret is kept.
						Replace it too if it belongs to the previous application.
					</div>

					<div>
						<connection-test
							:key="selectedId ?? ''"
							:blocked-text="
								testBlocked
									? 'Complete the required Key Vault and application credential fields to test the connection.'
									: undefined
							"
							:payload="testPayload"
							:relevant="[
								draft.url,
								draft.tenantId,
								draft.clientId,
								draft.clientSecret,
							]"
							description="Send a test secret request using the configured application credentials."
							success-text="Azure Key Vault returned the expected response to the test request."
							success-title="Connection test successful"
							type="AzureConnection"
						/>
						<div class="tower-scp__identity-note tw:mt-2">
							<q-icon name="sym_o_info" size="1rem" />
							<span
								>The test requests a non-existent secret. Access to actual
								secrets has not been verified.</span
							>
						</div>
					</div>
				</settings-section>

				<connection-rules
					ref="rulesSection"
					v-model:rules="rules"
					:bases="basesSt.getBases"
					:item-options="{ secretPrefixes: 'secret names' }"
					:models="models"
					description="Define which configurations use this Key Vault connection."
					variables="AZURE keyVault"
				/>

				<save-panel
					v-if="changeCount > 0 || saving"
					:blocked-text="saveBlockedText"
					:change-count="isNew ? 0 : changeCount"
					:context="`Connection ${titleOf(draft)}`"
					:has-errors="problems.length > 0"
					:incomplete="!showSummary"
					:loading="saving"
					:save-enabled="changeCount > 0"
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
interface AzureConnection {
	_id?: string;
	system: string;
	enabled: boolean;
	tenantId: string;
	clientId: string;
	// The change of the secret: the saved one is never sent to the browser
	clientSecret?: SecretChange;
	clientSecretConfigured?: boolean;
	// Saved, but it cannot be decrypted
	clientSecretState?: string;
	vaultName: string;
	url: string;
	items: Array<RuleItem>;
}

//====================================================
// Const
//====================================================
// Key Vault names: 3 to 24 letters, digits and hyphens
const VAULT_NAME = /^[a-zA-Z0-9-]{3,24}$/;

//====================================================
// Methods
//====================================================
const titleOf = (connection: AzureConnection | null) =>
	connection?.vaultName || (connection?._id ? 'No name' : 'New connection');

// Which application signs in where, without its secret
const identityText = (connection: AzureConnection | null) =>
	[
		`Tenant ${shortId(connection?.tenantId) || 'not set'}`,
		`Client ${shortId(connection?.clientId) || 'not set'}`,
	].join(' · ');

const metaOf = (connection: AzureConnection | null, count: number | null) =>
	[
		identityText(connection),
		...(count === null ? [] : [rulesText(count)]),
	].join(' · ');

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
} = useRuleConnections<AzureConnection>({
	system: 'AzureConnection',
	blank: () => ({
		system: 'AzureConnection',
		enabled: true,
		tenantId: '',
		clientId: '',
		vaultName: '',
		url: '',
		items: [],
	}),
	secrets: ['clientSecret'],
	changes: (now, then) =>
		(['vaultName', 'url', 'tenantId', 'clientId'] as const)
			.map((field) => !same(now[field], then[field]))
			.filter(Boolean).length + (secretChanged(now.clientSecret) ? 1 : 0),
	errors: (now) => {
		const result = new Map<string, string>();
		if (!now.vaultName) {
			result.set('vaultName', "Key Vault name can't be empty");
		}
		if (!now.url) {
			result.set('url', "Key Vault URL can't be empty");
		}
		if (!now.tenantId) {
			result.set('tenantId', "Directory (tenant) ID can't be empty");
		}
		if (!now.clientId) {
			result.set('clientId', "Application (client) ID can't be empty");
		}
		if (!hasSecret(now.clientSecretConfigured, now.clientSecret)) {
			result.set('clientSecret', "Client secret can't be empty");
		}
		return result;
	},
	title: titleOf,
	// The client secret is never searched
	searchable: (el) => [el.vaultName, el.url, el.tenantId, el.clientId],
});

//====================================================
// Computed
//====================================================
// The URL of the vault in the public Azure cloud, offered, never applied
const standardUrl = computed(() => {
	const name = draft.value?.vaultName ?? '';
	if (!VAULT_NAME.test(name)) {
		return '';
	}
	const url = `https://${name.toLowerCase()}.vault.azure.net`;
	return draft.value?.url === url ? '' : url;
});

const secretKept = computed(
	() =>
		!isNew.value &&
		!!saved.value &&
		!!draft.value &&
		(!same(draft.value.tenantId, saved.value.tenantId) ||
			!same(draft.value.clientId, saved.value.clientId)) &&
		!secretChanged(draft.value.clientSecret) &&
		!!saved.value.clientSecretConfigured,
);

const testBlocked = computed(
	() =>
		!draft.value?.url ||
		!draft.value.tenantId ||
		!draft.value.clientId ||
		!hasSecret(draft.value.clientSecretConfigured, draft.value.clientSecret),
);

// Without a new secret, the backend tests with the saved one of this connection
const testPayload = computed(() => ({
	...(draft.value?._id ? { _id: draft.value._id } : {}),
	system: 'AzureConnection',
	url: draft.value?.url,
	vaultName: draft.value?.vaultName,
	tenantId: draft.value?.tenantId,
	clientId: draft.value?.clientId,
	...(draft.value?.clientSecret
		? { clientSecret: draft.value.clientSecret }
		: {}),
}));
</script>
