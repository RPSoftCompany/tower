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
	<div class="tower-connection">
		<header class="tower-connection__header">
			<h2 class="tower-connection__title">Vault</h2>
			<p class="tower-connection__description">
				Configure the HashiCorp Vault server used to retrieve Vault variables.
			</p>
		</header>

		<div v-if="loading && !saved" class="tower-entity-list__state">
			<q-spinner size="1.25rem" />
			<span>Loading Vault settings…</span>
		</div>
		<empty-state
			v-else-if="loadError"
			error
			icon="sym_o_error"
			text="Check your connection and try again."
			title="Vault settings could not be loaded"
		>
			<q-btn
				class="tower-btn-secondary"
				flat
				icon="sym_o_refresh"
				label="Try again"
				@click="load"
			/>
		</empty-state>

		<template v-else-if="draft && saved">
			<connection-activation
				v-model="draft.enabled"
				:saved="saved.enabled"
				description="Allow Tower to read Vault variables. While disabled, Vault variables have no value."
				title="Vault connection"
			/>

			<settings-section
				description="Configure the address of the Vault server."
				title="Connection details"
			>
				<field-help>
					<template #default="{ describedBy }">
						<q-input
							:aria-describedby="describedBy"
							v-model="draft.url"
							class="tower-mono-input"
							hide-bottom-space
							label="URL"
							outlined
						/>
					</template>
					<template #help
						>The address of the Vault server. Example:
						<code>https://vault.example.com:8200</code></template
					>
				</field-help>
				<connection-test
					:payload="{ _id: draft._id, system: 'Vault', url: draft.url }"
					:relevant="[draft.url]"
					description="Checks that the Vault server responds. Tokens are not checked."
					success-note="Token validity and access to Vault secrets have not been verified."
					success-text="The server is reachable."
					success-title="Vault server responded"
					type="Vault"
				/>
			</settings-section>

			<settings-section
				description="Configure the credentials Tower uses to read Vault variables."
				title="Tokens"
			>
				<div
					aria-labelledby="tower-token-mode-title"
					class="tower-token-mode"
					role="radiogroup"
				>
					<div id="tower-token-mode-title" class="tower-token-mode__title">
						Token configuration
					</div>
					<q-radio
						v-for="option of MODES"
						:key="option.value"
						v-model="mode"
						:val="option.value"
						class="tower-token-mode__option"
					>
						<span class="tower-token-mode__label">{{ option.label }}</span>
						<span class="tower-token-mode__text">{{ option.text }}</span>
					</q-radio>
					<span v-if="modeChanged" class="tower-pending tw:mt-0"
						>Changes when you save</span
					>
				</div>

				<!-- One token for everything -->
				<div v-if="mode === 'shared'" class="tower-token-shared">
					<field-help
						:text="
							hasSecret(saved.globalTokenConfigured, draft.globalToken)
								? 'This token is used for all Vault requests.'
								: 'No token configured. This token is used for all Vault requests.'
						"
					>
						<template #default="{ describedBy }">
							<credential-field
								v-model="draft.globalToken"
								:aria-describedby="describedBy"
								:configured="!!saved.globalTokenConfigured"
								:unreadable="saved.globalTokenState === 'unreadable'"
								hidden-text="The token is hidden."
								label="Vault token"
								noun="token"
								removable
							/>
						</template>
					</field-help>
					<span
						v-if="globalTokenChanged && !saved.globalTokenConfigured"
						class="tower-pending"
						>New token
					</span>
					<q-input
						:hint="PREFIXES_HINT"
						:model-value="globalPrefixesText"
						class="tw:mt-4"
						label="Allowed secret paths"
						outlined
						@update:model-value="setGlobalPrefixes(`${$event ?? ''}`)"
					/>
					<span v-if="globalPrefixesChanged" class="tower-pending"
						>Allowed paths change when you save</span
					>
					<span v-if="hiddenChanges > 0" class="tower-settings-note tw:mt-2">
						{{ hiddenChanges === 1 ? '1 change' : `${hiddenChanges} changes` }}
						to token assignments will be saved too. Switch to Per-base-value
						tokens to review them.
					</span>
				</div>

				<!-- A token for each base model value -->
				<div v-else class="tower-token-assignments">
					<div class="tower-token-assignments__header">
						<div class="tw:flex-1 tw:min-w-0">
							<div
								id="tower-token-assignments-title"
								class="tower-token-assignments__title"
							>
								Token assignments
							</div>
							<div class="tower-token-assignments__count">
								{{ countText }}
							</div>
						</div>
						<q-btn
							v-if="!creating"
							class="tw:bg-action"
							flat
							icon="sym_o_add"
							label="Add token"
							no-caps
							@click="openCreate"
						/>
					</div>

					<form
						v-if="creating"
						aria-labelledby="tower-new-token-title"
						class="tower-token-create"
						@keydown.esc="closeCreate"
						@submit.prevent="addToken"
					>
						<div>
							<div id="tower-new-token-title" class="tw:font-medium">
								New token assignment
							</div>
							<div class="tower-token-assignments__count">
								Associate a Vault token with a configuration base value.
							</div>
						</div>
						<div class="tower-connection-fields__pair">
							<q-select
								aria-required="true"
								ref="baseSelect"
								v-model="newBase"
								:options="basesSt.getBases"
								emit-value
								hide-bottom-space
								label="Base"
								map-options
								option-label="name"
								option-value="name"
								outlined
								@update:model-value="loadValues"
							>
								<template #option="scope">
									<q-item v-bind="scope.itemProps">
										<q-item-section avatar class="tower-token-table__icon">
											<q-icon :name="scope.opt.icon || 'sym_o_domain'" />
										</q-item-section>
										<q-item-section>{{ scope.opt.name }}</q-item-section>
									</q-item>
								</template>
							</q-select>
							<field-help :text="newBase ? undefined : 'Choose a base first.'">
								<template #default="{ describedBy }">
									<q-select
										:aria-describedby="describedBy"
										aria-required="true"
										v-model="newValue"
										:disable="!newBase"
										:error="!!duplicate"
										:error-message="duplicate"
										:loading="loadingValues"
										:options="valueNames"
										hide-bottom-space
										label="Value"
										outlined
									/>
								</template>
							</field-help>
						</div>
						<secret-input
							v-model="newToken"
							aria-required="true"
							label="Vault token"
						/>
						<q-input
							v-model="newPrefixes"
							:hint="PREFIXES_HINT"
							label="Allowed secret paths"
							outlined
						/>
						<div class="tower-token-create__actions">
							<q-btn flat label="Cancel" no-caps @click="closeCreate" />
							<q-btn
								:disable="!canAdd"
								class="tw:bg-action"
								flat
								label="Add token"
								no-caps
								type="submit"
							/>
						</div>
					</form>

					<div
						v-if="rows.length === 0 && !creating"
						class="tower-token-assignments__empty"
					>
						<div class="tw:font-medium">No tokens configured</div>
						<div class="tower-token-assignments__count">
							Associate a Vault token with a configuration base value.
						</div>
					</div>
					<table
						v-else-if="rows.length > 0"
						aria-labelledby="tower-token-assignments-title"
						class="tower-token-table tower-stack-table"
						role="table"
					>
						<!-- The roles keep it a table when narrow, where its rows are
						     cards: a display other than a table's drops them in WebKit -->
						<thead role="rowgroup">
							<tr role="row">
								<th role="columnheader" scope="col">Base</th>
								<th role="columnheader" scope="col">Value</th>
								<th role="columnheader" scope="col">Token</th>
								<th role="columnheader" scope="col">Allowed secret paths</th>
								<th role="columnheader" scope="col">
									<span class="tw:sr-only">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody role="rowgroup">
							<template v-for="row of rows" :key="row.key">
								<tr
									:class="{
										'tower-token-table__row--removed': row.state === 'removed',
									}"
									role="row"
								>
									<td data-label="Base" role="cell">
										<span class="tower-token-table__base">
											<q-icon
												:name="iconOf(row.base)"
												class="tower-token-table__icon"
												size="1rem"
											/>
											<span>{{ row.base }}</span>
										</span>
									</td>
									<td
										class="tower-token-table__value"
										data-label="Value"
										role="cell"
									>
										{{ row.name }}
									</td>
									<td data-label="Token" role="cell">
										<span
											v-if="row.token || row.tokenConfigured"
											aria-label="Token configured"
											class="tower-token-table__mask"
											>••••••••</span
										>
										<span v-else class="tower-token-table__none">No token</span>
										<span
											v-if="row.unreadable"
											class="tower-token-table__state tw:text-warning"
											role="status"
											>Cannot be decrypted: replace the token</span
										>
										<span
											v-if="row.state !== 'saved'"
											class="tower-pending tower-token-table__state"
											>{{ STATE_TEXT[row.state] }}</span
										>
									</td>
									<td
										class="tower-token-table__value"
										data-label="Allowed secret paths"
										role="cell"
									>
										<span v-if="(row.prefixes ?? []).length > 0">{{
											(row.prefixes ?? []).join(', ')
										}}</span>
										<span v-else class="tower-token-table__none">Any</span>
									</td>
									<td class="tower-token-table__actions" role="cell">
										<q-btn
											v-if="row.state === 'removed'"
											:aria-label="`Keep the Vault token for ${row.base}: ${row.name}`"
											class="tower-btn-secondary"
											flat
											label="Keep"
											no-caps
											padding="xs sm"
											@click="keepToken(row)"
										/>
										<template v-else>
											<q-btn
												:aria-label="`Replace the Vault token for ${row.base}: ${row.name}`"
												class="tower-token-table__action"
												flat
												icon="sym_o_edit"
												padding="xs"
												@click="openReplace(row)"
											/>
											<q-btn
												:aria-label="`Change the allowed secret paths for ${row.base}: ${row.name}`"
												class="tower-token-table__action"
												flat
												icon="sym_o_rule"
												padding="xs"
												@click="openPrefixes(row)"
											/>
											<q-btn
												:aria-label="`Remove Vault token for ${row.base}: ${row.name}`"
												class="tower-token-table__action"
												flat
												icon="sym_o_delete"
												padding="xs"
												@click="removeToken(row)"
											/>
										</template>
									</td>
								</tr>
								<tr
									v-if="replacing === row.key"
									class="tower-token-table__editor"
									role="row"
								>
									<td colspan="5" role="cell">
										<form
											class="tower-token-replace"
											@keydown.esc="closeReplace"
											@submit.prevent="replaceToken(row)"
										>
											<secret-input
												v-model="replacement"
												:data-token="row.key"
												:label="`New Vault token for ${row.base}: ${row.name}`"
												class="tw:flex-1 tw:min-w-0"
												dense
											/>
											<q-btn
												flat
												label="Cancel"
												no-caps
												@click="closeReplace"
											/>
											<q-btn
												:disable="!replacement"
												class="tw:bg-action"
												flat
												label="Replace token"
												no-caps
												type="submit"
											/>
										</form>
									</td>
								</tr>
								<tr
									v-if="editingPrefixes === row.key"
									class="tower-token-table__editor"
									role="row"
								>
									<td colspan="5" role="cell">
										<form
											class="tower-token-replace"
											@keydown.esc="closePrefixes"
											@submit.prevent="applyPrefixes(row)"
										>
											<q-input
												v-model="prefixDraft"
												:data-prefixes="row.key"
												:hint="PREFIXES_HINT"
												:label="`Allowed secret paths for ${row.base}: ${row.name}`"
												class="tw:flex-1 tw:min-w-0"
												dense
												outlined
											/>
											<q-btn
												flat
												label="Cancel"
												no-caps
												@click="closePrefixes"
											/>
											<q-btn
												class="tw:bg-action"
												flat
												label="Apply"
												no-caps
												type="submit"
											/>
										</form>
									</td>
								</tr>
							</template>
						</tbody>
					</table>

					<div class="tower-token-assignments__note">
						<q-icon name="sym_o_info" size="1rem" />
						<span>
							For a configuration, Tower tries the tokens of its base values one
							after another and uses the first one that returns the requested
							variable. A token with allowed secret paths reads only secrets at
							or below one of them.
						</span>
					</div>
				</div>
			</settings-section>

			<save-panel
				v-if="changeCount > 0 || saving"
				:change-count="changeCount"
				:loading="saving"
				:save-enabled="changeCount > 0"
				class="tower-connection__save"
				context="Vault settings"
				discardable
				@discard="discard"
				@save-clicked="save"
			/>
		</template>
	</div>
</template>

<script lang="ts" setup>
import FieldHelp from 'components/basic/fieldHelp.vue';
import { computed, nextTick, onMounted, Ref, ref, watch } from 'vue';
import { QSelect, useQuasar } from 'quasar';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import ConnectionActivation from 'components/connections/connectionActivation.vue';
import ConnectionTest from 'components/connections/connectionTest.vue';
import SecretInput from 'components/connections/secretInput.vue';
import CredentialField from 'components/connections/credentialField.vue';
import {
	hasSecret,
	SecretChange,
	secretChanged,
	withSecrets,
} from 'components/connections/credentials';
import { navigationStore } from 'stores/navigation';
import { prefixesFrom } from 'components/connections/configurationRules';

//====================================================
// Interfaces
//====================================================
interface VaultToken {
	base: string;
	name: string;
	// A new token, or the replacement of the saved one, never sent to the browser
	token?: string | undefined;
	tokenConfigured?: boolean | undefined;
	// Saved, but it cannot be decrypted
	tokenState?: string | undefined;
	// Prefixes of the secret paths the token may read; none: any
	prefixes?: Array<string> | undefined;
}

interface Vault {
	enabled: boolean;
	system: string;
	tokens: Array<VaultToken>;
	useGlobalToken: boolean;
	// The change of the shared token: the saved one is never sent to the browser
	globalToken?: SecretChange;
	globalTokenConfigured?: boolean | undefined;
	// Saved, but it cannot be decrypted
	globalTokenState?: string | undefined;
	globalTokenPrefixes: Array<string>;
	url: string;
	_id: string;
}

type RowState = 'saved' | 'new' | 'replaced' | 'changed' | 'removed';

interface Row extends VaultToken {
	key: string;
	state: RowState;
	// The saved token cannot be decrypted and is not being replaced
	unreadable?: boolean;
}

//====================================================
// Const
//====================================================
const $q = useQuasar();
const basesSt = basesStore();
const navigationSt = navigationStore();

// Both map to useGlobalToken; the other mode's settings are kept
const MODES = [
	{
		value: 'shared',
		label: 'Shared token',
		text: 'Use the same Vault token for all requests.',
	},
	{
		value: 'values',
		label: 'Per-base-value tokens',
		text: 'Associate individual Vault tokens with configuration base values.',
	},
] as const;

const PREFIXES_HINT =
	'Separated by commas, such as secret/data/billing/. Variables can refer only to secrets at or below one of these paths. Empty: any that the token can read.';

const STATE_TEXT: Record<RowState, string> = {
	saved: '',
	new: 'New token',
	replaced: 'Replacement pending',
	changed: 'Allowed paths change when you save',
	removed: 'Removed when you save',
};

//====================================================
// Data
//====================================================
const saved: Ref<Vault | null> = ref(null);
const draft: Ref<Vault | null> = ref(null);
const loading = ref(false);
const loadError = ref(false);
const saving = ref(false);

const creating = ref(false);
const baseSelect: Ref<QSelect | null> = ref(null);
const newBase: Ref<string | null> = ref(null);
const newValue: Ref<string | null> = ref(null);
const newToken = ref('');
const valueNames: Ref<Array<string>> = ref([]);
const loadingValues = ref(false);
let valuesRequest = 0;

const replacing: Ref<string | null> = ref(null);
const replacement = ref('');

const newPrefixes = ref('');
const editingPrefixes: Ref<string | null> = ref(null);
const prefixDraft = ref('');
// The shared token's prefixes as typed, so that a comma being typed stays
const globalPrefixesDraft: Ref<string | null> = ref(null);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await load();
});

//====================================================
// Computed
//====================================================
const keyOf = (token: VaultToken) => JSON.stringify([token.base, token.name]);

const copy = (value: Vault): Vault => ({
	...value,
	globalTokenPrefixes: [...value.globalTokenPrefixes],
	tokens: value.tokens.map((el) => ({
		...el,
		prefixes: [...(el.prefixes ?? [])],
	})),
});

const samePrefixes = (a?: Array<string>, b?: Array<string>) =>
	JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '');

const mode = computed({
	get: () => (draft.value?.useGlobalToken ? 'shared' : 'values'),
	set: (value) => {
		if (draft.value) {
			draft.value.useGlobalToken = value === 'shared';
		}
	},
});

const modeChanged = computed(
	() =>
		!!draft.value &&
		!!saved.value &&
		draft.value.useGlobalToken !== saved.value.useGlobalToken,
);

const globalTokenChanged = computed(() =>
	secretChanged(draft.value?.globalToken),
);

const globalPrefixesChanged = computed(
	() =>
		!!draft.value &&
		!!saved.value &&
		!samePrefixes(
			draft.value.globalTokenPrefixes,
			saved.value.globalTokenPrefixes,
		),
);

const globalPrefixesText = computed(
	() =>
		globalPrefixesDraft.value ??
		(draft.value?.globalTokenPrefixes ?? []).join(', '),
);

// Saved tokens in their order, with what happens to them, then the new ones
const rows = computed((): Array<Row> => {
	if (!draft.value || !saved.value) {
		return [];
	}
	const now = new Map(draft.value.tokens.map((el) => [keyOf(el), el]));
	const result: Array<Row> = saved.value.tokens.map((el) => {
		const key = keyOf(el);
		const current = now.get(key);
		if (!current) {
			return { ...el, key, state: 'removed' };
		}
		return {
			...current,
			key,
			unreadable: el.tokenState === 'unreadable' && !current.token,
			state: current.token
				? 'replaced'
				: samePrefixes(current.prefixes, el.prefixes)
					? 'saved'
					: 'changed',
		};
	});
	const old = new Set(result.map((el) => el.key));
	for (const el of draft.value.tokens) {
		if (!old.has(keyOf(el))) {
			result.push({ ...el, key: keyOf(el), state: 'new' });
		}
	}
	return result;
});

// Changes to the table while it is out of view
const hiddenChanges = computed(
	() => rows.value.filter((el) => el.state !== 'saved').length,
);

const countText = computed(() => {
	const count = draft.value?.tokens.length ?? 0;
	return count === 1 ? '1 configured token' : `${count} configured tokens`;
});

const duplicate = computed(() => {
	if (!draft.value || !newBase.value || !newValue.value) {
		return '';
	}
	const key = keyOf({ base: newBase.value, name: newValue.value });
	return draft.value.tokens.some((el) => keyOf(el) === key)
		? 'This base value has a token already. Replace it in the table.'
		: '';
});

const canAdd = computed(
	() =>
		!!newBase.value && !!newValue.value && !!newToken.value && !duplicate.value,
);

const changeCount = computed(() => {
	const now = draft.value;
	const then = saved.value;
	if (!now || !then) {
		return 0;
	}
	return (
		[
			now.enabled !== then.enabled,
			!same(now.url, then.url),
			now.useGlobalToken !== then.useGlobalToken,
			secretChanged(now.globalToken),
			globalPrefixesChanged.value,
		].filter(Boolean).length +
		rows.value.filter((el) => el.state !== 'saved').length
	);
});

//====================================================
// Methods
//====================================================
const iconOf = (base: string) =>
	basesSt.getBases.find((el) => el.name === base)?.icon || 'sym_o_domain';

// The connection as the API returns it, without credentials
const fromData = (data: Record<string, unknown>): Vault => ({
	enabled: !!data.enabled,
	system: 'Vault',
	url: `${data.url ?? ''}`,
	useGlobalToken: !!data.useGlobalToken,
	globalTokenConfigured: !!data.globalTokenConfigured,
	globalTokenState: data.globalTokenState as string | undefined,
	globalTokenPrefixes: [...((data.globalTokenPrefixes ?? []) as Array<string>)],
	tokens: ((data.tokens ?? []) as Array<VaultToken>).map((el) => ({
		base: el.base,
		name: el.name,
		tokenConfigured: !!el.tokenConfigured,
		tokenState: el.tokenState,
		prefixes: [...(el.prefixes ?? [])],
	})),
	_id: `${data._id ?? ''}`,
});

const load = async () => {
	loading.value = true;
	loadError.value = false;
	try {
		const filter = { where: { system: 'Vault' } };
		const response = await towerAxios.get(
			`/connections?filter=${JSON.stringify(filter)}`,
		);
		saved.value = fromData(response.data[0]);
		draft.value = copy(saved.value);
	} catch (e) {
		loadError.value = true;
	}
	loading.value = false;
};

/**
 * Values of the chosen base; a late answer for another base is dropped
 */
const loadValues = async () => {
	const request = ++valuesRequest;
	newValue.value = null;
	valueNames.value = [];
	if (!newBase.value) {
		return;
	}
	loadingValues.value = true;
	const filter = { where: { base: newBase.value }, order: 'name ASC' };
	try {
		const response = await towerAxios.get(
			`/configurationModels?filter=${JSON.stringify(filter)}`,
		);
		if (request === valuesRequest) {
			valueNames.value = (response.data as Array<ConfigurationModel>).map(
				(el) => el.name,
			);
		}
	} catch (e) {
		if (request === valuesRequest) {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: 'Error collecting base values',
			});
		}
	}
	if (request === valuesRequest) {
		loadingValues.value = false;
	}
};

const openCreate = async () => {
	closeReplace();
	creating.value = true;
	await nextTick();
	baseSelect.value?.focus();
};

const closeCreate = () => {
	creating.value = false;
	newBase.value = null;
	newValue.value = null;
	newToken.value = '';
	newPrefixes.value = '';
	valueNames.value = [];
	valuesRequest++;
	loadingValues.value = false;
};

const addToken = () => {
	if (!draft.value || !canAdd.value || !newBase.value || !newValue.value) {
		return;
	}
	draft.value.tokens.push({
		base: newBase.value,
		name: newValue.value,
		token: newToken.value,
		prefixes: prefixesFrom(newPrefixes.value),
	});
	closeCreate();
};

const openReplace = async (row: Row) => {
	closePrefixes();
	replacing.value = row.key;
	replacement.value = '';
	await nextTick();
	// Quasar puts data attributes on the input itself
	document
		.querySelector<HTMLInputElement>(`input[data-token='${row.key}']`)
		?.focus();
};

const closeReplace = () => {
	replacing.value = null;
	replacement.value = '';
};

const replaceToken = (row: Row) => {
	const token = draft.value?.tokens.find((el) => keyOf(el) === row.key);
	if (token && replacement.value) {
		token.token = replacement.value;
	}
	closeReplace();
};

// A saved token stays in the table until saving; a new one just goes
const removeToken = (row: Row) => {
	if (!draft.value) {
		return;
	}
	if (replacing.value === row.key) {
		closeReplace();
	}
	draft.value.tokens = draft.value.tokens.filter((el) => keyOf(el) !== row.key);
};

// Back in its saved place
const keepToken = (row: Row) => {
	if (!draft.value || !saved.value) {
		return;
	}
	const order = saved.value.tokens.map(keyOf);
	const position = (token: VaultToken) => {
		const index = order.indexOf(keyOf(token));
		return index === -1 ? order.length : index;
	};
	const original = saved.value.tokens.find((el) => keyOf(el) === row.key);
	if (original) {
		draft.value.tokens = [...draft.value.tokens, { ...original }].sort(
			(a, b) => position(a) - position(b),
		);
	}
};

const setGlobalPrefixes = (text: string) => {
	globalPrefixesDraft.value = text;
	if (draft.value) {
		draft.value.globalTokenPrefixes = prefixesFrom(text);
	}
};

const openPrefixes = async (row: Row) => {
	closeReplace();
	editingPrefixes.value = row.key;
	prefixDraft.value = (row.prefixes ?? []).join(', ');
	await nextTick();
	document
		.querySelector<HTMLInputElement>(`input[data-prefixes='${row.key}']`)
		?.focus();
};

const closePrefixes = () => {
	editingPrefixes.value = null;
	prefixDraft.value = '';
};

const applyPrefixes = (row: Row) => {
	const token = draft.value?.tokens.find((el) => keyOf(el) === row.key);
	if (token) {
		token.prefixes = prefixesFrom(prefixDraft.value);
	}
	closePrefixes();
};

const discard = () => {
	if (saved.value) {
		draft.value = copy(saved.value);
	}
	globalPrefixesDraft.value = null;
	closeReplace();
	closePrefixes();
	closeCreate();
};

const save = async () => {
	if (!draft.value || saving.value) {
		return;
	}
	const snapshot = copy(draft.value);
	saving.value = true;
	try {
		// Tokens left out are kept by the backend
		const response = await towerAxios.patch('/connections', {
			...withSecrets(snapshot, ['globalToken']),
			globalTokenPrefixes: snapshot.globalTokenPrefixes,
			tokens: snapshot.tokens.map((el) =>
				el.token
					? {
							base: el.base,
							name: el.name,
							token: el.token,
							prefixes: el.prefixes ?? [],
						}
					: { base: el.base, name: el.name, prefixes: el.prefixes ?? [] },
			),
		});
		saved.value = fromData(response.data);
		// Edits made meanwhile stay; the tokens saved are not kept in the page
		const now = draft.value;
		if (now) {
			if (now.globalToken === snapshot.globalToken) {
				now.globalToken = undefined;
			}
			now.globalTokenConfigured = saved.value.globalTokenConfigured;
			for (const token of now.tokens) {
				const sent = snapshot.tokens.find((el) => keyOf(el) === keyOf(token));
				if (sent && sent.token === token.token) {
					token.token = undefined;
				}
				token.tokenConfigured = saved.value.tokens.some(
					(el) => keyOf(el) === keyOf(token),
				);
			}
		}
		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'Vault settings saved successfully',
		});
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving Vault settings',
		});
	}
	saving.value = false;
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
