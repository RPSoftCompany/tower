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
						This deletes the connection to namespace
						<b>{{ saved?.namespace }}</b> on
						<span class="tower-mono">{{ saved?.url }}</span>, and its
						{{ definitionsText(saved?.items.length ?? 0) }}, right away.
					</div>
					<div>
						Tower stops writing configurations through it. Secrets already
						written to the namespace are not deleted, and the cluster, namespace
						and token are not changed.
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
			empty-icon="sym_o_deployed_code"
			empty-text="Add a connection to write configurations to Kubernetes Secrets."
			empty-title="No Kubernetes connections configured."
			search-label="Filter connections"
			title="Connections"
			@add="requestSelect('new')"
			@retry="load"
		>
			<settings-entity-item
				v-if="selectedId === 'new'"
				:active="true"
				:detail="hostOf(draft)"
				:meta="definitionsText(activeRules.length)"
				:name="draft?.namespace || 'New connection'"
				icon="sym_o_deployed_code"
			>
				<span class="tower-pending tw:mt-0">New</span>
			</settings-entity-item>
			<settings-entity-item
				v-for="connection of shownConnections"
				:key="connection._id ?? ''"
				:active="connection._id === selectedId"
				:detail="hostOf(connection)"
				:meta="metaOf(connection)"
				:name="connection.namespace || 'No namespace'"
				icon="sym_o_deployed_code"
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
			aria-label="Kubernetes connection"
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
				icon="sym_o_deployed_code"
				title="Select a connection to view and manage its destination, authentication and Secret definitions."
			/>
			<div v-else ref="formArea" class="tower-scp">
				<header class="tower-entity-header">
					<span class="tower-entity-header__avatar">
						<q-icon
							aria-hidden="true"
							name="sym_o_deployed_code"
							size="1.5rem"
						/>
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
							Kubernetes connection ·
							{{ definitionsText(activeRules.length) }}
						</div>
					</div>
					<q-btn
						:aria-label="
							isNew ? 'Remove the new connection' : `Delete ${titleOf(saved)}`
						"
						:label="isNew ? 'Remove' : 'Delete connection'"
						class="tower-btn-secondary"
						flat
						icon="sym_o_delete"
						no-caps
						@click="askDelete"
					/>
				</header>

				<validation-summary
					v-if="showSummary"
					:problems="problems"
					:scope="formArea"
					@reveal="reveal"
				/>

				<settings-section
					description="Configure the cluster and namespace where Tower writes Kubernetes Secrets."
					title="Cluster destination"
				>
					<div class="tower-k8s__destination">
						<field-help>
							<template #default="{ describedBy }">
								<q-input
									v-model="draft.url"
									:aria-describedby="describedBy"
									:error="!!errorOf('url')"
									:error-message="errorOf('url')"
									aria-required="true"
									autocomplete="off"
									class="tower-mono-input"
									hide-bottom-space
									label="Cluster URL"
									outlined
									spellcheck="false"
									@blur="touch('url')"
								/>
							</template>
							<template #help
								>The address of the Kubernetes API. Example:
								<code>https://api.example.com:6443</code></template
							>
						</field-help>
						<q-input
							v-model="draft.namespace"
							:error="!!errorOf('namespace')"
							:error-message="errorOf('namespace')"
							aria-required="true"
							autocomplete="off"
							class="tower-mono-input"
							hide-bottom-space
							label="Namespace"
							outlined
							spellcheck="false"
							@blur="touch('namespace')"
						/>
					</div>
				</settings-section>

				<settings-section
					description="Configure the access token used to authenticate with the Kubernetes cluster."
					title="Authentication"
				>
					<credential-field
						v-model="draft.token"
						:error="errorOf('token')"
						:configured="!!saved.tokenConfigured"
						aria-required="true"
						hidden-text="The credential is hidden."
						label="Access token"
						noun="token"
						@blur="touch('token')"
					/>
					<div>
						<connection-test
							:key="selectedId ?? ''"
							:blocked-text="
								!draft.url ||
								!draft.namespace ||
								!hasSecret(draft.tokenConfigured, draft.token)
									? 'Complete the cluster destination and access token fields to test the connection.'
									: undefined
							"
							:payload="testPayload"
							:relevant="[draft.url, draft.namespace, draft.token]"
							description="List Secrets in the configured namespace using the access token."
							success-note="No Secrets were written. Permissions to create or update Secrets have not been verified."
							success-text="The Kubernetes API responded and Secret listing succeeded."
							success-title="Connection test successful"
							type="KubernetesConnection"
						/>
						<div class="tower-scp__identity-note tw:mt-2">
							<q-icon name="sym_o_info" size="1rem" />
							<span
								>No Secrets are written. Permissions to create or update Secrets
								are not verified.</span
							>
						</div>
					</div>
				</settings-section>

				<connection-rules
					ref="rulesSection"
					v-model:rules="rules"
					:bases="basesSt.getBases"
					:count-of="definitionsText"
					:item-options="itemOptions"
					:models="models"
					add-label="Add Secret"
					description="Define which configurations are written to Kubernetes Secrets when saved."
					title="Secrets"
				>
					<template #empty>
						<div data-error-target class="tw:flex tw:flex-col tw:gap-1">
							<div class="tw:font-medium">
								No Secret definitions configured.
							</div>
							<div class="tower-token-assignments__count">
								Add at least one Secret definition to complete this connection.
							</div>
							<q-btn
								class="tower-btn-secondary tw:self-start tw:mt-1"
								flat
								icon="sym_o_add"
								label="Add Secret"
								no-caps
								@click="rulesSection?.add?.()"
							/>
						</div>
					</template>

					<template #title="{ rule }">
						<div class="tower-k8s__secret">{{ secretTitle(rule) }}</div>
						<div class="tower-k8s__secret-data">{{ dataText(rule) }}</div>
					</template>

					<template #editor="{ rule }">
						<div>
							<div class="tower-scp__subtitle">Destination</div>
							<div class="tower-connection__description">
								The Secret written when a matching configuration is saved.
							</div>
						</div>
						<field-help>
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									:error="!!itemError(rule, 'secretName')"
									:error-message="itemError(rule, 'secretName')"
									:model-value="(rule.item.__secretName__ as string) ?? ''"
									autocomplete="off"
									class="tower-mono-input"
									hide-bottom-space
									label="Secret name (optional)"
									outlined
									spellcheck="false"
									@blur="touch(`${rule.key}.secretName`)"
									@update:model-value="
										rule.item.__secretName__ = String($event ?? '') || null
									"
								/>
							</template>
							<template #help
								>Lower case letters, numbers and dashes. Base names in braces
								are replaced with the configuration's values. Leave empty to use
								the value of <code>{{ defaultSecretName }}</code>. Example:
								<code>{{ exampleSecretName }}</code></template
							>
						</field-help>
						<dl class="tower-k8s__context">
							<dt>Namespace</dt>
							<dd>
								<span class="tower-mono">{{ draft.namespace || '—' }}</span>
								· From this connection<template
									v-if="!isNew && draft.namespace !== saved.namespace"
									>; not saved yet, Secrets are written to
									<span class="tower-mono">{{ saved.namespace }}</span> until
									you save</template
								>
							</dd>
						</dl>

						<div>
							<div
								:id="`tower-k8s-data-${rule.key}`"
								class="tower-scp__subtitle"
							>
								Secret data
							</div>
							<div
								:aria-labelledby="`tower-k8s-data-${rule.key}`"
								class="tower-scp__methods"
								role="radiogroup"
							>
								<q-radio
									:model-value="rule.item.__mode__"
									color="accent"
									label="All variables"
									val="Full"
									@update:model-value="rule.item.__mode__ = $event"
								/>
								<q-radio
									:model-value="rule.item.__mode__"
									color="accent"
									label="One key from a template"
									val="Variable"
									@update:model-value="rule.item.__mode__ = $event"
								/>
							</div>
							<div class="tower-connection__description">
								{{
									rule.item.__mode__ === 'Full'
										? "Each variable of the configuration becomes a key. The Secret's data is replaced on every write."
										: 'The template, rendered with the configuration, is written to one key. Other keys of the Secret are kept.'
								}}
							</div>
						</div>
						<div
							v-if="rule.item.__mode__ !== 'Full'"
							class="tower-connection-fields"
						>
							<q-input
								:error="!!itemError(rule, 'variableName')"
								:error-message="itemError(rule, 'variableName')"
								:model-value="(rule.item.__variableName__ as string) ?? ''"
								aria-required="true"
								autocomplete="off"
								class="tower-mono-input"
								hide-bottom-space
								label="Key"
								outlined
								spellcheck="false"
								@blur="touch(`${rule.key}.variableName`)"
								@update:model-value="
									rule.item.__variableName__ = String($event ?? '')
								"
							/>
							<field-help>
								<template #default="{ describedBy }">
									<q-select
										:aria-describedby="describedBy"
										:error="!!itemError(rule, 'template')"
										:error-message="itemError(rule, 'template')"
										:model-value="rule.item.__template__ ?? null"
										:options="templates"
										aria-required="true"
										emit-value
										hide-bottom-space
										label="Template"
										map-options
										option-label="url"
										option-value="_id"
										outlined
										@blur="touch(`${rule.key}.template`)"
										@update:model-value="rule.item.__template__ = $event"
									/>
								</template>
								<template #help
									>An endpoint from Endpoints and templates, rendered with the
									configuration.</template
								>
							</field-help>
						</div>
					</template>

					<template #match="{ rule }">
						<template v-if="restrictedOrAny(rule)">
							Written to the Secret
							<span class="tower-mono">{{ secretTitle(rule) }}</span> in
							namespace
							<span class="tower-mono">{{ draft.namespace || '—' }}</span>{{
								nameNote(rule)
							}}.
						</template>
					</template>

					<template #behaviour>
						Any value means that the definition does not restrict that
						configuration base. When a configuration, or one of its constant
						variables, is saved, every matching definition of every Kubernetes
						connection writes, in list order. Writes that resolve to the same
						Secret overwrite each other. Saving these settings writes nothing,
						and removing a definition does not delete Secrets already written.
					</template>
				</connection-rules>

				<save-panel
					v-if="changeCount > 0 || saving"
					:blocked-text="saveBlockedText ?? ''"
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
import { computed, onMounted, Ref, ref } from 'vue';
import { towerAxios } from 'boot/axios';
import FieldHelp from 'components/basic/fieldHelp.vue';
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
import { Rule, RuleItem } from 'components/connections/configurationRules';
import {
	same,
	shortId,
	useRuleConnections,
} from 'components/connections/useRuleConnections';
import { RestConfiguration } from 'pages/settings/types/restConfiguration';

//====================================================
// Interfaces
//====================================================
interface KubernetesConnection {
	_id?: string;
	system: string;
	enabled: boolean;
	url: string;
	namespace: string;
	// The change of the token: the saved one is never sent to the browser
	token?: SecretChange;
	tokenConfigured?: boolean;
	// Bases (null: any value), __secretName__, __mode__ (Full or Variable),
	// __variableName__ and __template__ (the id of an endpoint)
	items: Array<RuleItem>;
}

//====================================================
// Data
//====================================================
const templates: Ref<Array<RestConfiguration>> = ref([]);

//====================================================
// Methods
//====================================================
const titleOf = (connection: KubernetesConnection | null) =>
	connection?.namespace || 'New connection';

const definitionsText = (count: number) =>
	count === 1 ? '1 Secret definition' : `${count} Secret definitions`;

// The cluster, as short as it can be: the address without its scheme
const hostOf = (connection: KubernetesConnection | null) =>
	(connection?.url ?? '').replace(/^https?:\/\//, '');

// Connections to the same namespace of the same cluster are told apart by id
const metaOf = (connection: KubernetesConnection) => {
	const parts = [definitionsText(connection.items.length)];
	const twins = connections.value.filter(
		(el) => el.url === connection.url && el.namespace === connection.namespace,
	);
	if (twins.length > 1) {
		parts.push(`Connection ${shortId(connection._id)}`);
	}
	return parts.join(' · ');
};

const lastBase = computed(() => {
	const bases = basesSt.getBases;
	return bases[bases.length - 1]?.name ?? '';
});

const defaultSecretName = computed(() => `{${lastBase.value}}`);
const exampleSecretName = computed(
	() => `app-{${basesSt.getBases[0]?.name ?? 'Base'}}`,
);

// The name pattern of the Secret, as the backend resolves it
const secretTitle = (rule: Rule) =>
	(rule.item.__secretName__ as string) || defaultSecretName.value;

// How the name becomes the Secret's, as the backend resolves it
const nameNote = (rule: Rule) =>
	/\{[^}]+\}/.test(secretTitle(rule))
		? ", with base names replaced by the configuration's values, in lower case"
		: '';

const templateUrl = (id: unknown) =>
	templates.value.find((el) => el._id === id)?.url;

const dataText = (rule: Rule) => {
	const named = rule.item.__secretName__ ? '' : 'Default name · ';
	if (rule.item.__mode__ === 'Full') {
		return `${named}All variables`;
	}
	const url = templateUrl(rule.item.__template__);
	return `${named}Key ${rule.item.__variableName__ || '(not set)'} from template ${url ?? '(not set)'}`;
};

// A rule matching nothing (a base never chosen) writes nowhere
const restrictedOrAny = (rule: Rule) =>
	basesSt.getBases.every((base) => rule.item[base.name] !== undefined);

/**
 * Valid Secret names: lower case letters, numbers, dashes and base names in
 * braces
 */
const secretNameError = (value: unknown) => {
	const name = `${value ?? ''}`;
	if (!name || /^[0-9a-z-]+$/.test(name)) {
		return '';
	}
	let rest = name;
	for (const base of basesSt.getBases) {
		rest = rest.replace(`{${base.name}}`, '');
	}
	if (/\{.*\}/.test(rest)) {
		return 'Invalid base name';
	}
	if (rest && !/^[0-9a-z-]+$/.test(rest)) {
		return 'Secret name can contain only numbers, lower case letters and dashes';
	}
	return '';
};

// Problems of each field of a definition
const fieldErrors = (rule: Rule): Record<string, string> => {
	const result: Record<string, string> = {};
	const name = secretNameError(rule.item.__secretName__);
	if (name) {
		result.secretName = name;
	}
	if (rule.item.__mode__ !== 'Full') {
		if (!rule.item.__variableName__) {
			result.variableName = "Key can't be empty";
		}
		if (!rule.item.__template__) {
			result.template = "Template can't be empty";
		}
	}
	return result;
};

// The position of a definition, to name it in messages
const positionOf = (rule: Rule): number =>
	activeRules.value.findIndex((el: Rule) => el.key === rule.key) + 1;

/**
 * The item saved for a definition: every field kept, any value as null, a
 * base never chosen left out (it matches nothing, as before)
 */
const itemOf = (rule: Rule): RuleItem => {
	const item: RuleItem = { ...rule.item };
	for (const base of basesSt.getBases) {
		if (item[base.name] !== undefined) {
			item[base.name] = item[base.name] || null;
		}
	}
	item.__secretName__ = item.__secretName__ || null;
	if (item.__mode__ === 'Full') {
		delete item.__variableName__;
		delete item.__template__;
	}
	// The name earlier versions showed
	item.__name__ = basesSt.getBases
		.map((base) => (item[base.name] as string) || 'ANY')
		.join('/');
	return item;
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
	touched,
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
	ruleErrorsOf,
	touch,
	load,
	requestSelect,
	confirmSwitch,
	saveAndSwitch,
	discard,
	save,
	askDelete,
	deleteConnection,
} = useRuleConnections<KubernetesConnection>({
	system: 'KubernetesConnection',
	blank: () => ({
		system: 'KubernetesConnection',
		enabled: true,
		url: '',
		namespace: '',
		items: [],
	}),
	secrets: ['token'],
	changes: (now, then) =>
		[
			!same(now.url, then.url),
			!same(now.namespace, then.namespace),
			secretChanged(now.token),
		].filter(Boolean).length,
	errors: (now) => {
		const result = new Map<string, string>();
		if (!now.url) {
			result.set('url', "Cluster URL can't be empty");
		} else if (!/https*:\/\//.test(now.url)) {
			result.set('url', 'Invalid Cluster URL');
		}
		if (!now.namespace) {
			result.set('namespace', "Namespace can't be empty");
		} else if (
			now.namespace.length > 63 ||
			!/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(now.namespace)
		) {
			result.set(
				'namespace',
				'Use at most 63 lowercase letters, digits and "-", starting and ending with a letter or digit',
			);
		}
		if (!hasSecret(now.tokenConfigured, now.token)) {
			result.set('token', "Access token can't be empty");
		}
		return result;
	},
	title: titleOf,
	// Never the token
	searchable: (el) => [el.namespace, el.url],
	incompleteText:
		'Complete the required connection details and add a Secret definition.',
	itemOf,
	ruleErrors: (rule: Rule): Array<string> =>
		Object.values(fieldErrors(rule)).map(
			(message) => `Secret definition ${positionOf(rule)}: ${message}`,
		),
	requiredItemsText: 'At least one Secret definition is required.',
	strictAny: true,
});

const activeRules = computed((): Array<Rule> =>
	rules.value.filter((el: Rule) => !el.removed),
);

// A field's problem, once touched or after a save was tried
const itemError = (rule: Rule, field: string) =>
	showErrors.value || touched.value.has(`${rule.key}.${field}`)
		? (fieldErrors(rule)[field] ?? '')
		: '';

const itemOptions = computed(() => ({
	noun: 'definition',
	listLabel: 'Secret definitions',
	icon: 'sym_o_lock',
	scopeText:
		'Choose which configurations trigger a write to this Secret. A base left at Any value does not restrict the match.',
	label: (rule: Rule) => `Secret definition ${secretTitle(rule)}`,
	errorOf: (rule: Rule) =>
		showErrors.value || touched.value.size > 0
			? (ruleErrorsOf(rule)[0]?.replace(/^Secret definition \d+: /, '') ?? '')
			: '',
	blank: () => ({ __secretName__: null, __mode__: 'Full' }),
	strictAny: true,
}));

// Only what the test uses: never the definitions. Without a new token, the
// backend tests with the saved one of this connection
const testPayload = computed(() => ({
	...(draft.value?._id ? { _id: draft.value._id } : {}),
	system: 'KubernetesConnection',
	url: draft.value?.url ?? '',
	namespace: draft.value?.namespace ?? '',
	...(draft.value?.token ? { token: draft.value.token } : {}),
}));

/**
 * Shows every error, opening the definitions that have one
 */
const reveal = () => {
	showErrors.value = true;
	rulesSection.value?.expand?.(
		activeRules.value
			.filter((rule) => ruleErrorsOf(rule).length > 0)
			.map((rule) => rule.key),
	);
};

onMounted(async () => {
	try {
		templates.value = (await towerAxios.get('/restConfigurations')).data;
	} catch (e) {
		// Without them, a template shows as not set
	}
});
</script>
