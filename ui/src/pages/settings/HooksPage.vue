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
		:dirty="changeCount > 0"
		:discard="discardChanges"
		:editor="editor"
		:has="hasEvent"
		:ready="loaded"
		:selected="currentId || null"
		back-label="All models"
		detail-label="Event details"
		missing-text="This event does not exist, or cannot be shown."
		@select="selectEvent"
	>
		<template #dialogs>
			<unsaved-switch-dialog
				v-model="switchDialog"
				:can-save="changeCount > 0 && errorCount === 0 && !saving"
				:current="contextText"
				:next="pendingParent ? eventName(pendingParent) : ''"
				@discard="discardAndSwitch"
				@save="saveAndSwitch"
			/>

			<!-- A saved hook is deleted only when the changes are saved -->
			<q-dialog v-model="deleteDialog">
				<q-card class="tw:w-130 tw:max-w-full">
					<q-card-section>
						<div class="text-h6">Delete hook?</div>
					</q-card-section>
					<q-card-section class="tw:flex tw:flex-col tw:gap-3">
						<div>
							The {{ deleteItem?.method }} hook to
							<span class="tower-hook__url">{{ deleteItem?.url }}</span> will no
							longer be called on {{ contextText }}.
						</div>
						<div class="tw:text-secondary">
							It is deleted when you save the changes.
						</div>
					</q-card-section>
					<q-card-actions align="right">
						<q-btn v-close-popup flat label="Cancel" />
						<q-btn
							v-close-popup
							class="tower-btn-destructive"
							flat
							label="Delete hook"
							@click="confirmDelete"
						/>
					</q-card-actions>
				</q-card>
			</q-dialog>
		</template>
		<template #list>
			<!-- Models and their events -->
			<settings-entity-list
				:count-text="`${models.length} ${models.length === 1 ? 'model' : 'models'}`"
				:error="loadError"
				:loading="loading"
				:searchable="false"
				:shown="models.length"
				:total="models.length"
				empty-icon="sym_o_webhook"
				empty-title="No hook-enabled models available."
				title="Models"
				@retry="getAllHooks"
			>
				<li v-for="model of models" :key="model.name" class="tower-hook-model">
					<button
						:aria-controls="`tower-hook-model-${model.name}`"
						:aria-expanded="!collapsed.has(model.name)"
						class="tower-entity-item tower-hook-model__toggle"
						type="button"
						@click="toggleModel(model.name)"
					>
						<q-icon
							:name="
								collapsed.has(model.name)
									? 'sym_o_chevron_right'
									: 'sym_o_expand_more'
							"
							aria-hidden="true"
							size="1.125rem"
						/>
						<q-icon
							:name="MODEL_ICONS[model.name] ?? 'sym_o_webhook'"
							aria-hidden="true"
							class="tower-entity-item__icon"
							size="1.125rem"
						/>
						<span class="tower-entity-item__name tw:flex-1">{{
							humanize(model.name)
						}}</span>
						<span
							v-if="collapsed.has(model.name) && hasPendingIn(model.name)"
							class="tower-pending"
							>Unsaved</span
						>
					</button>
					<ul
						v-show="!collapsed.has(model.name)"
						:id="`tower-hook-model-${model.name}`"
						class="tower-hook-model__events"
					>
						<li v-for="parent of model.events" :key="parent._id">
							<button
								:aria-current="parent._id === current?._id ? 'true' : undefined"
								:class="{
									'tower-entity-item--active': parent._id === current?._id,
								}"
								class="tower-entity-item tower-hook-event"
								type="button"
								@click="requestSwitch(parent)"
							>
								<span class="tower-entity-item__name tw:flex-1">{{
									humanize(parent.method)
								}}</span>
								<span
									v-if="parent._id === current?._id && changeCount > 0"
									class="tower-pending"
									>Unsaved</span
								>
								<span class="tower-entity-item__meta">{{
									hooksText(parent.hooks.length)
								}}</span>
							</button>
						</li>
					</ul>
				</li>
			</settings-entity-list>
		</template>
		<!-- The chosen event -->
		<empty-state
			v-if="!current"
			icon="sym_o_webhook"
			title="Select a lifecycle method to view and manage its hooks."
		/>
		<template v-else>
			<header class="tower-entity-header tw:flex-wrap">
				<span class="tower-entity-header__avatar">
					<q-icon
						:name="MODEL_ICONS[current.model] ?? 'sym_o_webhook'"
						aria-hidden="true"
						size="1.5rem"
					/>
				</span>
				<div class="tower-flow-text">
					<div class="tower-entity-header__meta">
						{{ humanize(current.model) }}
					</div>
					<h2 class="tower-entity-header__name">
						{{ humanize(current.method) }}
					</h2>
					<code class="tower-hook-event__id">{{ current.method }}</code>
				</div>
				<q-btn
					class="tw:bg-action"
					flat
					icon="sym_o_add"
					label="Add hook"
					no-caps
					@click="addHook"
				/>
			</header>
			<p class="tower-hook-event__description">
				{{ describeEvent(current.model, current.method) }}
			</p>

			<div class="tower-detail__sections">
				<section aria-labelledby="tower-hooks-title" class="tower-hooks">
					<div class="tower-hooks__head">
						<h3 id="tower-hooks-title" class="tower-hooks__title">
							Configured hooks
						</h3>
						<span class="tower-hooks__count">{{ draftCountText }}</span>
					</div>
					<p class="tower-hooks__description">
						Called one after another, in this order. A new hook is added at the
						end.
					</p>

					<empty-state
						v-if="draft.length === 0"
						icon="sym_o_webhook"
						text="Add a hook for the selected lifecycle method."
						title="No hooks configured"
					/>
					<ol v-else class="tower-hooks__list">
						<li
							v-for="hook of draft"
							:key="hook._id"
							:class="{
								'tower-hook--changed': stateOf(hook) !== '',
								'tower-hook--removed': removedIds.has(hook._id ?? ''),
							}"
							:data-hook="hook._id"
							class="tower-hook"
						>
							<div class="tower-hook__head">
								<button
									:aria-controls="`tower-hook-${hook._id}`"
									:aria-expanded="expanded.has(hook._id ?? '')"
									class="tower-hook__toggle"
									type="button"
									@click="toggleHook(hook._id ?? '')"
								>
									<q-icon
										:name="
											expanded.has(hook._id ?? '')
												? 'sym_o_expand_more'
												: 'sym_o_chevron_right'
										"
										aria-hidden="true"
										size="1.125rem"
									/>
									<span class="tower-hook__method">{{ hook.method }}</span>
									<span class="tower-hook__summary">
										<span :title="hook.url" class="tower-hook__url">{{
											hook.url || 'No URL yet'
										}}</span>
										<span class="tower-hook__meta">{{
											headersText(hook.headers?.length ?? 0)
										}}</span>
									</span>
								</button>
								<span
									v-if="errorsOf(hook).length > 0"
									class="tower-hook__error"
								>
									<q-icon aria-hidden="true" name="sym_o_error" size="1rem" />{{
										errorsOf(hook)[0]
									}}</span
								>
								<span v-if="stateOf(hook)" class="tower-pending">{{
									stateOf(hook)
								}}</span>
								<q-btn
									v-if="removedIds.has(hook._id ?? '')"
									:aria-label="`Keep the hook to ${hook.url}`"
									class="tower-btn-secondary"
									flat
									label="Undo"
									no-caps
									padding="xs sm"
									@click="undoDelete(hook)"
								/>
								<q-btn
									v-else
									:aria-label="
										isNew(hook)
											? `Remove unsaved hook to ${hook.url || 'a new URL'}`
											: `Delete hook to ${hook.url}`
									"
									class="tower-hook__delete"
									flat
									icon="sym_o_delete"
									padding="xs"
									@click="askDelete(hook)"
								/>
							</div>

							<div
								v-if="
									expanded.has(hook._id ?? '') &&
									!removedIds.has(hook._id ?? '')
								"
								:id="`tower-hook-${hook._id}`"
								class="tower-hook__body"
							>
								<div class="tower-hook__request-group">
									<div class="tower-hook__request">
										<q-select
											v-model="hook.method"
											:options="HTTP_METHODS"
											class="tower-hook__method-field"
											dense
											hide-bottom-space
											dropdown-icon="sym_o_keyboard_arrow_down"
											label="HTTP method"
											outlined
										/>
										<q-input
											aria-required="true"
											v-model="hook.url"
											:error="!!urlError(hook)"
											:error-message="urlError(hook)"
											:data-url="hook._id"
											class="tower-mono-input tw:flex-1 tw:min-w-60"
											hide-bottom-space
											dense
											label="Destination URL"
											outlined
										/>
									</div>
									<div class="tower-hook__section-text">
										The URL and headers are sent exactly as entered; variables
										are filled in only in the request body.
									</div>
								</div>

								<div class="tower-hook__headers">
									<div class="tower-hook__section-head">
										<div>
											<div class="tower-hook__section-title">HTTP headers</div>
											<div class="tower-hook__section-text">
												Additional headers included in the outgoing request.
											</div>
										</div>
										<q-btn
											:aria-label="`Add header to the hook to ${hook.url || 'a new URL'}`"
											class="tower-btn-secondary"
											flat
											icon="sym_o_add"
											label="Add header"
											no-caps
											@click="addHeader(hook)"
										/>
									</div>
									<div
										v-if="(hook.headers?.length ?? 0) > 0"
										class="tower-hook__section-text tw:mb-2"
									>
										Values of sensitive headers are encrypted, never shown again
										and sent only to this server: changing it to another server
										needs them entered again. Authentication headers are always
										sensitive.
									</div>
									<div
										v-if="(hook.headers?.length ?? 0) === 0"
										class="tower-hook__section-text"
									>
										No additional headers configured.
									</div>
									<div v-else class="tower-header-table">
										<div aria-hidden="true" class="tower-header-table__head">
											<span>Header</span>
											<span>Value</span>
											<span>Sensitive</span>
											<span />
										</div>
										<ul>
											<li
												v-for="(header, index) of hook.headers"
												:key="index"
												class="tower-header-table__row"
											>
												<!-- Column headings, in each row when they are stacked -->
												<span
													aria-hidden="true"
													class="tower-header-table__label tower-header-table__label--name"
													>Header</span
												>
												<span
													aria-hidden="true"
													class="tower-header-table__label tower-header-table__label--value"
													>Value</span
												>
												<span
													aria-hidden="true"
													class="tower-header-table__label tower-header-table__label--sensitive"
													>Sensitive</span
												>
												<q-input
													v-model="header.name"
													:aria-label="`Name of header ${index + 1}`"
													:data-header="`${hook._id}-${index}`"
													class="tower-mono-input tower-header-table__name"
													dense
													outlined
												/>
												<div
													v-if="
														isSensitive(header) &&
														header.valueConfigured &&
														header.value === undefined
													"
													class="tower-header-table__hidden tower-header-table__value"
												>
													<span
														:aria-label="`Value of header ${header.name} saved and hidden`"
														class="tower-token-table__mask"
														>••••••••</span
													>
													<q-btn
														:aria-label="`Replace the value of header ${header.name}`"
														class="tower-btn-secondary"
														flat
														label="Replace"
														no-caps
														padding="xs sm"
														@click="replaceHeader(hook, index)"
													/>
												</div>
												<q-input
													v-else
													v-model="header.value"
													:aria-label="`Value of header ${header.name || index + 1}`"
													:data-header-value="`${hook._id}-${index}`"
													:type="isSensitive(header) ? 'password' : 'text'"
													autocomplete="off"
													class="tower-mono-input tower-header-table__value"
													dense
													outlined
												/>
												<q-checkbox
													:aria-label="`Header ${header.name || index + 1} is sensitive`"
													:disable="isAuthHeader(header.name)"
													:model-value="isSensitive(header)"
													class="tower-header-table__sensitive"
													dense
													@update:model-value="setSensitive(header, $event)"
												>
													<q-tooltip v-if="isAuthHeader(header.name)"
														>Authentication headers are always
														sensitive</q-tooltip
													>
												</q-checkbox>
												<q-btn
													:aria-label="`Remove ${header.name || 'unnamed'} header`"
													class="tower-hook__delete tower-header-table__remove"
													flat
													icon="sym_o_delete"
													padding="xs"
													@click="removeHeader(hook, index)"
												/>
											</li>
										</ul>
									</div>
								</div>

								<fieldset class="tower-hook__payload">
									<legend class="tower-hook__section-title">
										Variables in the request body
									</legend>
									<q-radio
										v-model="hook.payload"
										class="tower-token-mode__option"
										val="nonSensitive"
									>
										<span class="tower-token-mode__label"
											>Without sensitive values</span
										>
										<span class="tower-token-mode__text"
											>Variables of type Password, Vault, AWS SM and Azure Key
											Vault are left out.</span
										>
									</q-radio>
									<q-radio
										v-model="hook.payload"
										class="tower-token-mode__option"
										val="all"
									>
										<span class="tower-token-mode__label">All variables</span>
										<span class="tower-token-mode__text"
											>Passwords are sent decrypted; Vault, AWS SM and Azure Key
											Vault variables as the reference they hold.</span
										>
									</q-radio>
								</fieldset>

								<div class="tower-hook__body-template">
									<div class="tower-hook__section-title">Request body</div>
									<div class="tower-hook__section-text">
										A Liquid template rendered with the data of the event. Sent
										with POST, PUT and PATCH only.
									</div>
									<details class="tower-hook__variables">
										<summary>Variables you can use</summary>
										<dl>
											<template
												v-for="variable of variablesHelp"
												:key="variable.name"
											>
												<dt>
													<code v-text="mustache(variable.name)" />
												</dt>
												<dd>{{ variable.text }}</dd>
											</template>
										</dl>
										<p>
											Loop over a list with
											<code v-text="LOOP_EXAMPLE" />
											and write any value as JSON with
											<code v-text="JSON_EXAMPLE" />. A missing value is written
											as nothing, not null.
										</p>
										<p>
											More in the LiquidJS documentation:
											<a
												href="https://liquidjs.com/tutorials/intro-to-liquid.html"
												rel="noopener noreferrer"
												target="_blank"
												>introduction to Liquid<span class="tw:sr-only">
													(opens in a new tab)</span
												></a
											>
											and
											<a
												href="https://liquidjs.com/filters/overview.html"
												rel="noopener noreferrer"
												target="_blank"
												>filters<span class="tw:sr-only">
													(opens in a new tab)</span
												></a
											>.
										</p>
									</details>
									<div class="tw:p-1 tw:bg-subtle tw:rounded tw:mt-2">
										<v-ace-editor
											v-model:value="hook.template"
											:options="ACE_OPTIONS"
											:theme="$q.dark.isActive ? 'monokai' : 'tomorrow'"
											class="tower-editor"
											lang="liquid"
											style="height: 12rem"
										/>
									</div>
								</div>
							</div>
						</li>
					</ol>
				</section>
			</div>
		</template>
		<save-panel
			v-if="changeCount > 0 || saving"
			:change-count="changeCount"
			:context="contextText"
			:error-text="errorText"
			:has-errors="errorCount > 0"
			:loading="saving"
			:save-enabled="changeCount > 0 && errorCount === 0"
			class="tower-detail__save"
			discardable
			@discard="discardChanges"
			@save-clicked="save()"
		/>
	</settings-master-detail>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, Ref, ref, watch } from 'vue';
import { Hook, HookHeader, HookParent } from 'pages/settings/types/hook';
import {
	compareEvents,
	copyHook,
	describeEvent,
	hookDiffers,
	hookRequestOf,
	humanize,
	isAuthHeader,
	MODEL_ICONS,
	templateVariables,
} from 'pages/settings/types/hooks';
import { basesStore } from 'stores/bases';
import { towerAxios } from 'boot/axios';
import { useQuasar } from 'quasar';
import { VAceEditor } from 'vue3-ace-editor';
import { ACE_OPTIONS } from 'components/settings/aceEditor';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SettingsMasterDetail from 'components/settings/settingsMasterDetail.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import UnsavedSwitchDialog from 'components/settings/unsavedSwitchDialog.vue';
import { navigationStore, UnsavedEditor } from 'stores/navigation';
import { v4 as uuidv4 } from 'uuid';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const navigationSt = navigationStore();
const basesSt = basesStore();
// Liquid examples; kept here, since a template cannot hold their braces
const mustache = (name: string) => `{{ ${name} }}`;
const LOOP_EXAMPLE =
	'{% for variable in variables %}{{ variable.name }}={{ variable.value }}{% endfor %}';
const JSON_EXAMPLE = '{{ variables | json }}';
const HTTP_METHODS = ['DELETE', 'GET', 'HEAD', 'PATCH', 'POST', 'PUT'];

//====================================================
// Data
//====================================================
// One document per model and event, each with its hooks in calling order
const allHooks: Ref<Array<HookParent>> = ref([]);
const loading = ref(false);
const loadError = ref(false);

const currentId = ref('');
// The hooks of the chosen event, as edited; saved ones are known by their id
const draft: Ref<Array<Hook>> = ref([]);
// Saved hooks staged for deletion
const removedIds: Ref<Set<string>> = ref(new Set());
const expanded: Ref<Set<string>> = ref(new Set());
const collapsed: Ref<Set<string>> = ref(new Set());

const deleteDialog = ref(false);
const deleteItem: Ref<Hook | null> = ref(null);

const switchDialog = ref(false);
const pendingParent: Ref<HookParent | null> = ref(null);

const saving = ref(false);

const detailOpen = ref(false);
// Loaded once, so that an event of the address can be found
const loaded = ref(false);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await getAllHooks();
});

//====================================================
// Computed
//====================================================
const models = computed(() => {
	const result: Array<{ name: string; events: Array<HookParent> }> = [];
	for (const parent of allHooks.value) {
		let model = result.find((el) => el.name === parent.model);
		if (!model) {
			model = { name: parent.model, events: [] };
			result.push(model);
		}
		model.events.push(parent);
	}
	result.sort((a, b) => a.name.localeCompare(b.name));
	result.forEach((el) =>
		el.events.sort((a, b) => compareEvents(a.method, b.method)),
	);
	return result;
});

const current = computed(
	() => allHooks.value.find((el) => el._id === currentId.value) ?? null,
);

const saved = computed(() => current.value?.hooks ?? []);

const variablesHelp = computed(() =>
	current.value
		? templateVariables(
				current.value.model,
				current.value.method,
				basesSt.getBases.map((el) => el.name),
			)
		: [],
);

const eventName = (parent: HookParent) =>
	`${humanize(parent.model)} · ${humanize(parent.method)}`;

const contextText = computed(() =>
	current.value ? eventName(current.value) : '',
);

const isNew = (hook: Hook) => !saved.value.some((el) => el._id === hook._id);

const stateOf = (hook: Hook) => {
	if (removedIds.value.has(hook._id ?? '')) {
		return 'Deleted when you save';
	}
	const original = saved.value.find((el) => el._id === hook._id);
	if (!original) {
		return 'New hook';
	}
	return hookDiffers(original, hook) ? 'Modified' : '';
};

const changeCount = computed(
	() => draft.value.filter((hook) => stateOf(hook) !== '').length,
);

// The rules are the ones the page had: present, http(s)://, not twice in the event
const urlError = (hook: Hook) => {
	if (!hook.url) {
		return "URL can't be empty";
	}
	if (!/^http(s)*:\/\//.test(hook.url)) {
		return 'Invalid URL';
	}
	const twice = draft.value.some(
		(el) =>
			el._id !== hook._id &&
			!removedIds.value.has(el._id ?? '') &&
			el.url === hook.url,
	);
	return twice ? 'Such URL exists already' : '';
};

// Only hooks being added or changed are checked
const originOf = (url: string) => {
	try {
		return new URL(url).origin;
	} catch {
		return url;
	}
};

const headerError = (hook: Hook) => {
	const headers = hook.headers ?? [];
	if (headers.some((el) => !el.name.trim())) {
		return 'Enter a name for every header';
	}
	if (
		headers.some((el) => isSensitive(el) && !el.value && !el.valueConfigured)
	) {
		return 'Enter a value for every sensitive header';
	}
	if (headers.some((el) => !isSensitive(el) && el.value === undefined)) {
		return 'Enter the values of headers that are no longer sensitive';
	}
	const original = saved.value.find((el) => el._id === hook._id);
	if (
		original &&
		originOf(original.url) !== originOf(hook.url) &&
		headers.some((el) => isSensitive(el) && el.value === undefined)
	) {
		return 'The URL is on another server: enter the sensitive header values again';
	}
	return '';
};

const errorsOf = (hook: Hook) => {
	const state = stateOf(hook);
	if (state !== 'New hook' && state !== 'Modified') {
		return [];
	}
	return [urlError(hook), headerError(hook)].filter((el) => el);
};

const errorCount = computed(
	() => draft.value.filter((hook) => errorsOf(hook).length > 0).length,
);

const errorText = computed(() =>
	errorCount.value === 1 ? 'Fix 1 hook' : `Fix ${errorCount.value} hooks`,
);

const hooksText = (count: number) =>
	`${count} ${count === 1 ? 'hook' : 'hooks'}`;

const headersText = (count: number) =>
	`${count} ${count === 1 ? 'header' : 'headers'}`;

const draftCountText = computed(() =>
	hooksText(
		draft.value.filter((el) => !removedIds.value.has(el._id ?? '')).length,
	),
);

const hasPendingIn = (model: string) =>
	current.value?.model === model && changeCount.value > 0;

//====================================================
// Methods
//====================================================
const getAllHooks = async () => {
	loading.value = true;
	loadError.value = false;

	try {
		const response = await towerAxios.get('/hooks');
		if (response.status === 200) {
			allHooks.value = response.data;
		}
		loaded.value = true;
	} catch (e) {
		loadError.value = true;
	}

	loading.value = false;
};

const hasEvent = (id: string) => allHooks.value.some((el) => el._id === id);
const selectEvent = (id: string) => {
	const parent = allHooks.value.find((el) => el._id === id);
	if (parent) {
		requestSwitch(parent);
	}
};

// The question of Tower can save the changes too
const editor: UnsavedEditor = {
	label: () => contextText.value,
	canSave: () =>
		changeCount.value > 0 && errorCount.value === 0 && !saving.value,
	save: () => save(),
};

const resetDraft = () => {
	draft.value = saved.value.map(copyHook);
	removedIds.value = new Set();
};

const toggleModel = (name: string) => {
	const result = new Set(collapsed.value);
	if (result.has(name)) {
		result.delete(name);
	} else {
		result.add(name);
	}
	collapsed.value = result;
};

const toggleHook = (id: string) => {
	const result = new Set(expanded.value);
	if (result.has(id)) {
		result.delete(id);
	} else {
		result.add(id);
	}
	expanded.value = result;
};

/**
 * Opens an event; unsaved changes are saved or discarded first
 */
const requestSwitch = (parent: HookParent) => {
	detailOpen.value = true;
	if (parent._id === currentId.value) {
		return;
	}

	if (changeCount.value > 0) {
		pendingParent.value = parent;
		switchDialog.value = true;
		return;
	}

	applySwitch(parent);
};

const applySwitch = (parent: HookParent) => {
	currentId.value = parent._id ?? '';
	resetDraft();
	// A single hook is shown open
	expanded.value = new Set(
		draft.value.length === 1 ? [draft.value[0]?._id ?? ''] : [],
	);
};

const discardAndSwitch = () => {
	const next = pendingParent.value;
	pendingParent.value = null;
	if (next) {
		applySwitch(next);
	}
};

const saveAndSwitch = async () => {
	const next = pendingParent.value;
	pendingParent.value = null;
	if ((await save()) && next) {
		applySwitch(next);
	}
};

const discardChanges = () => {
	resetDraft();
};

const focusLater = async (selector: string) => {
	await nextTick();
	const element = document.querySelector<HTMLElement>(selector);
	element?.scrollIntoView({ block: 'center' });
	// Quasar puts data attributes on the input itself
	(element?.matches('input')
		? element
		: element?.querySelector<HTMLInputElement>('input')
	)?.focus();
};

/**
 * Adds a hook at the end, with the defaults the page had
 */
const addHook = () => {
	const hook: Hook = {
		_id: uuidv4(),
		url: '',
		method: 'GET',
		template: '{}',
		headers: [],
		payload: 'nonSensitive',
	};
	draft.value = [...draft.value, hook];
	expanded.value = new Set([...expanded.value, hook._id ?? '']);
	void focusLater(`[data-url="${hook._id}"]`);
};

const addHeader = (hook: Hook) => {
	hook.headers = [
		...(hook.headers ?? []),
		{ name: '', value: '', sensitive: false },
	];
	void focusLater(`[data-header="${hook._id}-${hook.headers.length - 1}"]`);
};

const isSensitive = (header: HookHeader) =>
	!!header.sensitive || isAuthHeader(header.name);

// A sensitive value is never shown: changing it means typing a new one
const replaceHeader = (hook: Hook, index: number) => {
	const header = hook.headers?.[index];
	if (header) {
		header.value = '';
		void focusLater(`[data-header-value="${hook._id}-${index}"]`);
	}
};

const setSensitive = (header: HookHeader, value: boolean) => {
	header.sensitive = value;
	// An ordinary header shows its value: the hidden one must be typed again
	if (!value && header.valueConfigured && header.value === undefined) {
		header.value = '';
	}
};

const removeHeader = (hook: Hook, index: number) => {
	hook.headers = (hook.headers ?? []).filter((_, i) => i !== index);
};

const askDelete = (hook: Hook) => {
	// Never saved: nothing to delete
	if (isNew(hook)) {
		draft.value = draft.value.filter((el) => el._id !== hook._id);
		return;
	}

	deleteItem.value = hook;
	deleteDialog.value = true;
};

const confirmDelete = () => {
	const id = deleteItem.value?._id;
	if (id) {
		removedIds.value = new Set([...removedIds.value, id]);
	}
};

const undoDelete = (hook: Hook) => {
	const result = new Set(removedIds.value);
	result.delete(hook._id ?? '');
	removedIds.value = result;
};

/**
 * Saves the event's hooks with the requests the page used, one hook at a time:
 * deletions, then changes and additions in order. What is saved becomes the
 * baseline; the rest stays to be saved.
 */
const save = async () => {
	const parent = current.value;
	if (
		saving.value ||
		!parent?._id ||
		changeCount.value === 0 ||
		errorCount.value > 0
	) {
		return false;
	}

	saving.value = true;
	let failed = false;

	try {
		for (const id of removedIds.value) {
			await towerAxios.delete(`/hooks/${parent._id}/hookObject/${id}`);
		}

		for (const hook of draft.value) {
			const state = stateOf(hook);
			if (state === 'New hook') {
				await towerAxios.post(
					`/hooks/${parent._id}/hookObject`,
					hookRequestOf(hook),
				);
			} else if (state === 'Modified') {
				await towerAxios.put(
					`/hooks/${parent._id}/hookObject`,
					hookRequestOf(hook),
				);
			}
		}
	} catch (e) {
		failed = true;
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving hook configuration',
		});
	}

	await getAllHooks();

	if (failed) {
		// Deletions already done are no longer pending, nor shown
		const deleted = [...removedIds.value].filter(
			(id) => !saved.value.some((el) => el._id === id),
		);
		draft.value = draft.value.filter(
			(hook) => !deleted.includes(hook._id ?? ''),
		);
		removedIds.value = new Set(
			[...removedIds.value].filter((id) => !deleted.includes(id)),
		);
	} else {
		resetDraft();
		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'Hooks saved successfully',
		});
	}

	saving.value = false;
	return !failed;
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
