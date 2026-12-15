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
		<!-- A saved endpoint is deleted only when the changes are saved -->
		<q-dialog v-model="deleteDialog">
			<q-card class="tw:w-130 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Delete endpoint?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-3">
					<div>
						Requests to
						<span class="tower-endpoint__mono">/v1/{{ current?.url }}</span>
						will no longer be answered by this endpoint.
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
						label="Delete endpoint"
						@click="confirmDelete"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<q-dialog v-model="hierarchyDialog">
			<q-card class="tw:w-130 tw:max-w-full">
				<q-card-section>
					<div class="text-h6">Replace the URL pattern?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-2">
					<div>
						<span class="tower-endpoint__mono">/v1/{{ current?.url }}</span>
						is replaced with
						<span class="tower-endpoint__mono">/v1/{{ fullHierarchy }}</span
						>.
					</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						flat
						label="Replace"
						@click="setUrl(fullHierarchy)"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<!-- Endpoints, in the order requests are matched -->
		<settings-entity-list
			v-show="!narrow || !detailOpen"
			v-model:search="search"
			:count-text="countText"
			:error="loadError"
			:loading="loading"
			:searchable="!reordering"
			:shown="shown.length"
			:total="draft.length"
			add-label="Add endpoint"
			empty-icon="sym_o_api"
			empty-text="Add an endpoint to serve configurations through /v1."
			empty-title="No endpoints configured."
			search-label="Find endpoint"
			title="Endpoints"
			@add="addEndpoint"
			@retry="getAllEndpoints"
		>
			<template v-if="draft.length > 0" #tools>
				<q-btn
					v-if="!reordering"
					class="tower-btn-secondary tw:w-full"
					flat
					icon="sym_o_format_list_numbered"
					label="Reorder endpoints"
					no-caps
					@click="startReordering"
				/>
				<q-btn
					v-else
					class="tw:bg-action tw:w-full"
					flat
					icon="sym_o_check"
					label="Finish reordering"
					no-caps
					@click="reordering = false"
				/>
				<p class="tower-endpoint-list__note">
					<template v-if="reordering">
						Drag the handles, or use the arrows. Requests are checked against
						the endpoints in this order.
					</template>
					<template v-else-if="search">
						Reordering shows the whole list and clears your search.
					</template>
					<template v-else>
						Requests are checked against the endpoints in this order.
					</template>
				</p>
			</template>

			<template v-if="reordering">
				<li
					v-for="(item, index) of active"
					:key="item.key"
					:class="{
						'tower-hierarchy-row--dragging': dragKey === item.key,
						'tower-hierarchy-row--drop-before': dropIndex === index,
						'tower-hierarchy-row--drop-after':
							dropIndex === active.length && index === active.length - 1,
					}"
					:data-key="item.key"
					class="tower-endpoint-row"
					@dragover.prevent="dragOver($event, index)"
					@drop.prevent="drop"
				>
					<span
						:aria-label="`Drag ${urlText(item)}`"
						class="tower-hierarchy-row__handle"
						draggable="true"
						@dragend="dragEnd"
						@dragstart="dragStart($event, item.key)"
					>
						<q-icon name="sym_o_drag_indicator" size="1.125rem" />
					</span>
					<span class="tower-endpoint-item__position">{{
						position(index)
					}}</span>
					<span class="tower-endpoint-item__body">
						<span class="tower-endpoint-item__url">{{ urlText(item) }}</span>
						<span v-if="moved.has(item._id ?? item.key)" class="tower-pending"
							>Position changed</span
						>
					</span>
					<span class="tower-endpoint-row__actions">
						<q-btn
							:aria-label="`Move ${urlText(item)} up`"
							:disable="index === 0"
							data-move="up"
							flat
							icon="sym_o_arrow_upward"
							padding="xs"
							@click="move(item.key, index - 1, 'up')"
						/>
						<q-btn
							:aria-label="`Move ${urlText(item)} down`"
							:disable="index === active.length - 1"
							data-move="down"
							flat
							icon="sym_o_arrow_downward"
							padding="xs"
							@click="move(item.key, index + 1, 'down')"
						/>
					</span>
				</li>
			</template>
			<template v-else>
				<li v-for="item of shown" :key="item.key">
					<button
						:aria-current="item.key === currentKey ? 'true' : undefined"
						:class="{
							'tower-entity-item--active': item.key === currentKey,
							'tower-endpoint-item--removed': removed.has(item.key),
						}"
						:data-key="item.key"
						class="tower-entity-item tower-endpoint-item"
						type="button"
						@click="select(item.key)"
					>
						<span class="tower-endpoint-item__position">{{
							removed.has(item.key) ? '—' : position(indexOf(item.key))
						}}</span>
						<span class="tower-endpoint-item__body">
							<span class="tower-endpoint-item__url">{{ urlText(item) }}</span>
							<span
								v-for="state of statesOf(item)"
								:key="state"
								class="tower-pending"
								>{{ state }}</span
							>
						</span>
						<q-icon
							v-if="problemsOf(item).length > 0"
							class="tower-endpoint-item__error"
							name="sym_o_error"
							size="1.125rem"
						/>
						<span v-if="problemsOf(item).length > 0" class="tw:sr-only"
							>Has errors</span
						>
					</button>
				</li>
			</template>
		</settings-entity-list>
		<div aria-live="polite" class="tw:sr-only">{{ announcement }}</div>

		<!-- The chosen endpoint -->
		<section
			v-show="!narrow || detailOpen"
			aria-label="Endpoint details"
			class="tower-detail tower-endpoint"
		>
			<q-btn
				v-if="narrow"
				class="tw:self-start"
				flat
				icon="sym_o_arrow_back"
				label="All endpoints"
				no-caps
				@click="detailOpen = false"
			/>
			<empty-state
				v-if="!current && !loading"
				icon="sym_o_api"
				title="Select an endpoint to view and edit its definition and response template."
			/>

			<template v-if="current">
				<header class="tower-entity-header tower-endpoint__header">
					<span class="tower-entity-header__avatar tower-endpoint__avatar">
						<q-icon aria-hidden="true" name="sym_o_api" size="1.25rem" />
					</span>
					<div class="tw:flex-1 tw:min-w-0">
						<div class="tower-entity-header__meta">
							<template v-if="removed.has(current.key)">Endpoint</template>
							<template v-else>
								Position {{ indexOf(current.key) + 1 }} of {{ active.length }}
							</template>
							· Sent as {{ contentType }}
						</div>
						<h2
							:title="urlText(current)"
							class="tower-entity-header__name tower-endpoint__name"
						>
							{{ urlText(current) }}
						</h2>
						<span
							v-for="state of statesOf(current)"
							:key="state"
							class="tower-pending tw:mr-3"
							>{{ state }}</span
						>
					</div>
					<q-btn
						v-if="removed.has(current.key)"
						class="tower-btn-secondary"
						flat
						icon="sym_o_undo"
						label="Keep endpoint"
						no-caps
						@click="keep(current.key)"
					/>
					<q-btn
						v-else
						:aria-label="
							current._id
								? `Delete endpoint ${urlText(current)}`
								: `Remove new endpoint ${urlText(current)}`
						"
						class="tower-btn-secondary"
						flat
						icon="sym_o_delete"
						padding="sm"
						@click="requestDelete"
					>
						<q-tooltip>{{
							current._id ? 'Delete endpoint' : 'Remove new endpoint'
						}}</q-tooltip>
					</q-btn>
				</header>

				<!-- What requests the endpoint answers, and how -->
				<section
					aria-labelledby="tower-endpoint-definition"
					class="tower-endpoint__definition"
				>
					<h3 id="tower-endpoint-definition" class="tw:sr-only">
						Endpoint definition
					</h3>
					<div class="tower-endpoint__fields">
						<field-help class="tower-endpoint__url">
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									aria-required="true"
									ref="urlInput"
									:disable="removed.has(current.key)"
									:error="currentProblems.length > 0"
									:error-message="currentProblems.join('. ')"
									:model-value="current.url"
									class="tower-mono-input"
									data-url
									hide-bottom-space
									label="Endpoint URL pattern"
									outlined
									prefix="/v1/"
									@update:model-value="current.url = String($event ?? '')"
								/>
							</template>
							<template #help
								>Each placeholder takes its value from the same place in the
								request URL.</template
							>
						</field-help>
						<q-select
							:disable="removed.has(current.key)"
							:model-value="current.returnType"
							:options="RETURN_TYPES"
							class="tower-endpoint__type"
							emit-value
							hide-bottom-space
							label="Response type"
							map-options
							outlined
							@update:model-value="current.returnType = String($event)"
						/>
					</div>
					<div
						v-if="baseNames.length > 0"
						aria-label="Insert a base model placeholder at the cursor"
						class="tower-endpoint__chips"
						role="group"
					>
						<span class="tower-endpoint__chips-label">Insert</span>
						<button
							v-for="base of baseNames"
							:key="base"
							:aria-label="`Insert ${placeholder(base)}`"
							:disabled="removed.has(current.key)"
							class="tower-placeholder"
							type="button"
							@click="insertPlaceholder(base)"
							@mousedown.prevent
						>
							{{ placeholder(base) }}
						</button>
						<q-btn
							:disable="
								removed.has(current.key) || current.url === fullHierarchy
							"
							class="tower-endpoint__hierarchy"
							flat
							icon="sym_o_account_tree"
							label="Use full configuration hierarchy"
							no-caps
							size="sm"
							@click="useFullHierarchy"
						/>
					</div>
					<span v-else class="tower-endpoint__chips-label">
						No base models are defined yet, so there are no placeholders.
					</span>
				</section>
			</template>

			<!-- The editor stays mounted, so each endpoint keeps its undo history -->
			<section
				v-show="current"
				:class="{ 'tower-template--fullscreen': fullscreen }"
				aria-labelledby="tower-template-title"
				class="tower-template"
				@keydown.esc="leaveFullscreen"
			>
				<div class="tower-template__head">
					<div class="tower-template__heading">
						<h3 id="tower-template-title" class="tower-template__title">
							Response template
							<span
								v-if="fullscreen && current"
								class="tower-template__context"
								>{{ urlText(current) }}</span
							>
						</h3>
						<p class="tower-template__text">
							The body this endpoint returns, rendered with LiquidJS for each
							request.
						</p>
					</div>
					<div
						aria-label="Template tools"
						class="tower-template__tools"
						role="toolbar"
					>
						<q-btn
							aria-label="Find in template"
							flat
							icon="sym_o_search"
							padding="xs"
							@click="find"
						>
							<q-tooltip>Find in template (Ctrl+F)</q-tooltip>
						</q-btn>
						<q-btn
							:aria-pressed="wrap ? 'true' : 'false'"
							:class="{ 'tower-btn-secondary--on': wrap }"
							:label="wrap ? 'Wrap on' : 'Wrap off'"
							flat
							icon="sym_o_wrap_text"
							no-caps
							@click="toggleWrap"
						/>
						<q-btn
							flat
							icon="sym_o_content_copy"
							label="Copy"
							no-caps
							@click="copyTemplate"
						/>
						<q-btn
							:aria-expanded="referenceOpen ? 'true' : 'false'"
							:class="{ 'tower-btn-secondary--on': referenceOpen }"
							aria-controls="tower-template-reference"
							flat
							icon="sym_o_menu_book"
							label="Reference"
							no-caps
							@click="toggleReference"
						/>
						<q-btn
							ref="fullscreenButton"
							:aria-label="fullscreen ? 'Exit full screen' : 'Full screen'"
							:icon="
								fullscreen ? 'sym_o_close_fullscreen' : 'sym_o_open_in_full'
							"
							flat
							padding="xs"
							@click="toggleFullscreen"
						>
							<q-tooltip>{{
								fullscreen ? 'Exit full screen (Esc)' : 'Full screen'
							}}</q-tooltip>
						</q-btn>
					</div>
				</div>

				<div class="tower-template__body">
					<div class="tower-template__editor">
						<v-ace-editor
							:options="EDITOR_OPTIONS"
							class="tower-editor"
							:theme="$q.dark.isActive ? 'monokai' : 'tomorrow'"
							lang="liquid"
							value=""
							@init="initEditor"
						/>
					</div>

					<!-- What templates can use, checked against the /v1 endpoints -->
					<aside
						v-if="referenceOpen"
						id="tower-template-reference"
						:class="{
							'tower-reference--overlay': !wideReference && !fullscreen,
						}"
						aria-labelledby="tower-reference-title"
						class="tower-reference"
					>
						<header class="tower-reference__header">
							<h4 id="tower-reference-title" class="tower-reference__title">
								Template reference
							</h4>
							<q-btn
								aria-label="Close template reference"
								flat
								icon="sym_o_close"
								padding="xs"
								@click="toggleReference"
							/>
						</header>
						<div class="tower-reference__content">
							<h5>Data</h5>
							<dl>
								<template v-for="item of dataHelp" :key="item.code">
									<dt><code v-text="item.code" /></dt>
									<dd>{{ item.text }}</dd>
								</template>
							</dl>

							<h5>Each variable</h5>
							<dl>
								<template v-for="item of VARIABLE_PROPERTIES" :key="item.code">
									<dt><code v-text="item.code" /></dt>
									<dd>{{ item.text }}</dd>
								</template>
							</dl>

							<h5>Loops and conditions</h5>
							<pre v-text="LOOP_EXAMPLE" />
							<pre v-text="CONDITION_EXAMPLE" />
							<p>
								<code>case</code>, <code>assign</code>, <code>capture</code> and
								the other LiquidJS tags work as well.
							</p>

							<h5>Tower filters</h5>
							<dl>
								<template v-for="item of TOWER_FILTERS" :key="item.code">
									<dt><code v-text="item.code" /></dt>
									<dd>{{ item.text }}</dd>
								</template>
							</dl>

							<h5>Escaping</h5>
							<p v-if="current?.returnType === 'json'">
								For JSON, double quotes in string, password and list values are
								escaped before rendering, so
								<code v-text="QUOTED_VALUE" /> stays valid. Other characters,
								such as line breaks in text values, are not. The
								<code>json</code> filter escapes those quotes a second time.
							</p>
							<p v-else>
								For {{ returnTypeLabel(current?.returnType ?? '') }}, values are
								written exactly as stored: nothing is escaped.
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
						</div>
					</aside>
				</div>

				<div class="tower-template__status">
					<span>Liquid</span>
					<span>Ln {{ cursor.row + 1 }}, Col {{ cursor.column + 1 }}</span>
					<span>{{ indentText }}</span>
					<span>{{ lineCount }} {{ lineCount === 1 ? 'line' : 'lines' }}</span>
					<span class="tower-template__hint"
						>Enter to edit, Esc to leave the editor</span
					>
				</div>

				<save-panel
					v-if="fullscreen && (changeCount > 0 || saving)"
					:change-count="changeCount"
					:context="contextText"
					:error-text="errorText"
					:has-errors="errorCount > 0"
					:loading="saving"
					:save-enabled="changeCount > 0 && errorCount === 0"
					class="tower-template__save"
					discardable
					@discard="discardChanges"
					@save-clicked="save"
				/>
			</section>

			<save-panel
				v-if="!fullscreen && (changeCount > 0 || saving)"
				:change-count="changeCount"
				:context="contextText"
				:error-text="errorText"
				:has-errors="errorCount > 0"
				:loading="saving"
				:save-enabled="changeCount > 0 && errorCount === 0"
				class="tower-detail__save"
				discardable
				@discard="discardChanges"
				@save-clicked="save"
			/>
		</section>
	</div>
</template>

<script lang="ts" setup>
import FieldHelp from 'components/basic/fieldHelp.vue';
import { computed, nextTick, onMounted, reactive, Ref, ref, watch } from 'vue';
import { RestConfiguration } from 'pages/settings/types/restConfiguration';
import {
	changedParts,
	CONDITION_EXAMPLE,
	DEFAULT_TEMPLATE,
	EndpointDraft,
	hierarchyPattern,
	insertAt,
	LOOP_EXAMPLE,
	placeholder,
	RETURN_TYPES,
	returnTypeLabel,
	templateData,
	toDraft,
	TOWER_FILTERS,
	urlProblems,
	VARIABLE_PROPERTIES,
} from 'pages/settings/types/endpoints';
import { moveItem, movedKeys } from 'pages/settings/types/hierarchy';
import { towerAxios } from 'boot/axios';
import { VAceEditor } from 'vue3-ace-editor';
import modeLiquidUrl from 'ace-builds/src-noconflict/mode-liquid?url';
import themeMonokaiUrl from 'ace-builds/src-noconflict/theme-monokai?url';
import themeTomorrowUrl from 'ace-builds/src-noconflict/theme-tomorrow?url';
import snippetsLiquidUrl from 'ace-builds/src-noconflict/snippets/html?url';
import searchboxUrl from 'ace-builds/src-noconflict/ext-searchbox?url';
import 'ace-builds/src-noconflict/ext-language_tools';
import ace, { Ace } from 'ace-builds';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import { copyToClipboard, QBtn, QInput, useQuasar } from 'quasar';
import { basesStore } from 'stores/bases';
import { navigationStore } from 'stores/navigation';
import { v4 as uuidv4 } from 'uuid';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const basesSt = basesStore();
const navigationSt = navigationStore();

ace.config.setModuleUrl('ace/mode/liquid', modeLiquidUrl);
ace.config.setModuleUrl('ace/theme/monokai', themeMonokaiUrl);
ace.config.setModuleUrl('ace/theme/tomorrow', themeTomorrowUrl);
ace.config.setModuleUrl('ace/snippets/liquid', snippetsLiquidUrl);
ace.config.setModuleUrl('ace/ext/searchbox', searchboxUrl);
ace.require('ace/ext/language_tools');

const EDITOR_OPTIONS = {
	useWorker: true,
	enableBasicAutocompletion: true,
	enableSnippets: true,
	enableLiveAutocompletion: true,
	showPrintMargin: false,
	// No automatic closing: it turns {{ into {{} and leaves stray braces
	behavioursEnabled: false,
	fontSize: '13px',
	// Tab moves on once Esc has left the editor
	enableKeyboardAccessibility: true,
};
const QUOTED_VALUE = '"{{ var.value }}"';
const WRAP_KEY = 'tower.template.wrap';
const REFERENCE_KEY = 'tower.template.reference';

//====================================================
// Data
//====================================================
const saved: Ref<Array<RestConfiguration>> = ref([]);
const draft: Ref<Array<EndpointDraft>> = ref([]);
// Saved endpoints deleted when the changes are saved
const removed: Ref<Set<string>> = ref(new Set());
// Endpoints the user moved, to tell which ones changed place
const touched: Ref<Set<string>> = ref(new Set());
const currentKey = ref('');
const search = ref('');
const reordering = ref(false);
const loading = ref(false);
const loadError = ref(false);
const saving = ref(false);
const announcement = ref('');

const deleteDialog = ref(false);
const hierarchyDialog = ref(false);
const urlInput: Ref<QInput | null> = ref(null);
const fullscreenButton: Ref<QBtn | null> = ref(null);

const dragKey = ref('');
const dropIndex: Ref<number | null> = ref(null);

const narrow = computed(() => $q.screen.width < 1100);
const wideReference = computed(() => $q.screen.width >= 1500);
const detailOpen = ref(false);

// Editor: one session per endpoint keeps its undo history, cursor and scroll
let editor: Ace.Editor | null = null;
const sessions = new Map<string, Ace.EditSession>();
const emptySession = ace.createEditSession('', 'ace/mode/liquid' as never);
const cursor = reactive({ row: 0, column: 0 });
const lineCount = ref(0);
const indentText = ref('');
const wrap = ref(localStorage.getItem(WRAP_KEY) === 'true');
const referenceOpen = ref(localStorage.getItem(REFERENCE_KEY) === 'true');
const fullscreen = ref(false);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await getAllEndpoints();
});

//====================================================
// Computed
//====================================================
const baseNames = computed(() => basesSt.getBases.map((base) => base.name));
const fullHierarchy = computed(() => hierarchyPattern(baseNames.value));
const dataHelp = computed(() => templateData(baseNames.value));

const savedById = computed(
	() => new Map(saved.value.map((el) => [el._id ?? '', el])),
);
const active = computed(() =>
	draft.value.filter((el) => !removed.value.has(el.key)),
);
const current = computed(
	() => draft.value.find((el) => el.key === currentKey.value) ?? null,
);

const moved = computed(() =>
	movedKeys(
		saved.value.map((el) => el._id ?? ''),
		active.value.map((el) => el._id ?? el.key),
		new Set(
			[...touched.value].map(
				(key) => draft.value.find((el) => el.key === key)?._id ?? key,
			),
		),
	),
);

const shown = computed(() => {
	const text = search.value.trim().toLowerCase();
	return text
		? draft.value.filter((el) => el.url.toLowerCase().includes(text))
		: draft.value;
});

const countText = computed(() => {
	const total = draft.value.length;
	const noun = total === 1 ? 'endpoint' : 'endpoints';
	return shown.value.length === total
		? `${total} ${noun}`
		: `${shown.value.length} of ${total} ${noun}`;
});

const contentType = computed(
	() =>
		RETURN_TYPES.find((el) => el.value === current.value?.returnType)
			?.contentType ?? '',
);

const statesOf = (item: EndpointDraft) => {
	if (removed.value.has(item.key)) {
		return ['Deleted when you save'];
	}
	const base = item._id ? savedById.value.get(item._id) : undefined;
	if (!base) {
		return ['New endpoint'];
	}
	const states: Array<string> = [];
	if (changedParts(item, base).length > 0) {
		states.push('Modified');
	}
	if (moved.value.has(item._id ?? '')) {
		states.push('Position changed');
	}
	return states;
};

const changed = computed(() =>
	draft.value.filter((el) => statesOf(el).length > 0),
);
const changeCount = computed(() => changed.value.length);

// A saved URL left as it was does not conflict with one being changed
const keepsSavedUrl = (item: EndpointDraft) =>
	!!item._id && savedById.value.get(item._id)?.url === item.url;

const problemsOf = (item: EndpointDraft) =>
	removed.value.has(item.key)
		? []
		: urlProblems(
				item,
				active.value.filter(
					(other) => !keepsSavedUrl(item) || keepsSavedUrl(other),
				),
				baseNames.value,
			);
const currentProblems = computed(() =>
	current.value ? problemsOf(current.value) : [],
);
const errorCount = computed(
	() => active.value.filter((el) => problemsOf(el).length > 0).length,
);
const errorText = computed(() =>
	errorCount.value === 1
		? 'Fix the URL pattern of 1 endpoint'
		: `Fix the URL patterns of ${errorCount.value} endpoints`,
);

// What the save bar says the changes are
const contextText = computed(() => {
	const [only] = changed.value;
	if (changed.value.length !== 1 || !only) {
		return `${changed.value.length} endpoints changed`;
	}
	const base = only._id ? savedById.value.get(only._id) : undefined;
	const parts = removed.value.has(only.key)
		? ['deleted']
		: !base
			? ['new endpoint']
			: [
					...changedParts(only, base),
					...(moved.value.has(only._id ?? '') ? ['position'] : []),
				];
	const text = parts.join(', ');
	return `${urlText(only)} · ${text.charAt(0).toUpperCase()}${text.slice(1)}`;
});

//====================================================
// Methods
//====================================================
const urlText = (item: EndpointDraft) =>
	item.url ? `/v1/${item.url}` : 'New endpoint';

const indexOf = (key: string) => active.value.findIndex((el) => el.key === key);
const position = (index: number) => String(index + 1).padStart(2, '0');

const getAllEndpoints = async () => {
	loading.value = true;
	loadError.value = false;
	try {
		const filter = { order: 'sequenceNumber ASC' };
		const response = await towerAxios.get(
			`/restConfigurations?filter=${JSON.stringify(filter)}`,
		);
		saved.value = response.data as Array<RestConfiguration>;
		resetDraft();
	} catch (e) {
		loadError.value = true;
	}
	loading.value = false;
};

const resetDraft = () => {
	draft.value = saved.value.map((el) => toDraft(el));
	removed.value = new Set();
	touched.value = new Set();
	sessions.clear();
	if (!draft.value.some((el) => el.key === currentKey.value)) {
		currentKey.value = narrow.value ? '' : (draft.value[0]?.key ?? '');
	}
	void showSession();
};

const select = (key: string) => {
	currentKey.value = key;
	detailOpen.value = true;
};

const addEndpoint = async () => {
	const item: EndpointDraft = {
		key: uuidv4(),
		url: fullHierarchy.value,
		returnType: 'json',
		template: DEFAULT_TEMPLATE,
	};
	search.value = '';
	reordering.value = false;
	draft.value = [...draft.value, item];
	select(item.key);
	announcement.value = 'New endpoint added at the end of the list';
	await nextTick();
	urlInput.value?.focus();
};

const requestDelete = () => {
	const item = current.value;
	if (!item) {
		return;
	}
	if (item._id) {
		deleteDialog.value = true;
		return;
	}

	// Never saved: nothing to delete, the addition is cancelled
	const index = draft.value.indexOf(item);
	draft.value = draft.value.filter((el) => el.key !== item.key);
	sessions.delete(item.key);
	currentKey.value =
		draft.value[Math.min(index, draft.value.length - 1)]?.key ?? '';
	announcement.value = 'New endpoint removed';
};

const confirmDelete = () => {
	if (current.value) {
		removed.value = new Set([...removed.value, current.value.key]);
		announcement.value = `${urlText(current.value)} will be deleted when you save`;
	}
};

const keep = (key: string) => {
	const next = new Set(removed.value);
	next.delete(key);
	removed.value = next;
};

const discardChanges = () => {
	resetDraft();
};

//----------------------------------------------------
// URL pattern
//----------------------------------------------------
const setUrl = (url: string) => {
	if (current.value) {
		current.value.url = url;
	}
};

/**
 * Inserts a placeholder where the cursor is, or in place of the selection
 */
const insertPlaceholder = async (base: string) => {
	const item = current.value;
	const input = urlInput.value?.getNativeElement() as
		HTMLInputElement | undefined;
	if (!item || !input) {
		return;
	}

	const result = insertAt(
		item.url,
		placeholder(base),
		input.selectionStart ?? item.url.length,
		input.selectionEnd ?? item.url.length,
	);
	item.url = result.value;
	await nextTick();
	input.focus();
	input.setSelectionRange(result.cursor, result.cursor);
};

const useFullHierarchy = () => {
	if (!current.value?.url) {
		setUrl(fullHierarchy.value);
	} else {
		hierarchyDialog.value = true;
	}
};

//----------------------------------------------------
// Order
//----------------------------------------------------
const startReordering = () => {
	search.value = '';
	reordering.value = true;
};

/**
 * Moves an endpoint to a place in the list of endpoints kept
 */
const moveTo = (key: string, to: number) => {
	const target = active.value[to];
	const from = draft.value.findIndex((el) => el.key === key);
	const item = draft.value[from];
	if (!target || !item || target.key === key) {
		return;
	}

	draft.value = moveItem(
		draft.value,
		from,
		draft.value.findIndex((el) => el.key === target.key),
	);
	touched.value = new Set([...touched.value, key]);
	announcement.value = `${urlText(item)} moved to position ${to + 1}`;
};

// Keeps the focus on the arrow used
const move = async (key: string, to: number, direction: string) => {
	moveTo(key, to);
	await nextTick();
	const row = document.querySelector(`.tower-endpoint-row[data-key="${key}"]`);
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
		const row = (event.target as HTMLElement).closest('li');
		if (row) {
			event.dataTransfer.setDragImage(row, 16, 16);
		}
	}
};

// Before or after the row under the pointer
const dragOver = (event: DragEvent, index: number) => {
	if (!dragKey.value) {
		return;
	}
	const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
	dropIndex.value =
		event.clientY > box.top + box.height / 2 ? index + 1 : index;
};

const drop = () => {
	const from = indexOf(dragKey.value);
	if (from >= 0 && dropIndex.value !== null) {
		const to = from < dropIndex.value ? dropIndex.value - 1 : dropIndex.value;
		moveTo(dragKey.value, to);
	}
	dragEnd();
};

// Ending without a drop leaves the order as it was
const dragEnd = () => {
	dragKey.value = '';
	dropIndex.value = null;
};

//----------------------------------------------------
// Editor
//----------------------------------------------------
const initEditor = (instance: Ace.Editor) => {
	editor = instance;
	editor.on('change', () => {
		const item = current.value;
		if (item && editor && editor.session === sessions.get(item.key)) {
			item.template = editor.getValue();
		}
		lineCount.value = editor?.session.getLength() ?? 0;
	});
	editor.on('changeSelection', updateCursor);
	void showSession();
};

const sessionOf = (item: EndpointDraft) => {
	let session = sessions.get(item.key);
	if (!session) {
		session = ace.createEditSession(item.template, 'ace/mode/liquid' as never);
		session.setUndoManager(new ace.UndoManager());
		session.setUseWrapMode(wrap.value);
		sessions.set(item.key, session);
	}
	return session;
};

const updateCursor = () => {
	const session = editor?.session;
	if (!editor || !session) {
		return;
	}
	const position = editor.getCursorPosition();
	cursor.row = position.row;
	cursor.column = position.column;
	lineCount.value = session.getLength();
	indentText.value = session.getUseSoftTabs()
		? `Spaces: ${session.getTabSize()}`
		: `Tab size: ${session.getTabSize()}`;
};

const showSession = async () => {
	if (!editor) {
		return;
	}
	const item = current.value;
	editor.setSession(item ? sessionOf(item) : emptySession);
	editor.setReadOnly(!item || removed.value.has(item.key));
	updateCursor();

	// Measured again: the editor may have started while hidden
	await nextTick();
	editor?.renderer.updateFontSize();
	editor?.resize(true);
};

const find = () => {
	editor?.execCommand('find');
};

const toggleWrap = () => {
	wrap.value = !wrap.value;
	localStorage.setItem(WRAP_KEY, String(wrap.value));
	sessions.forEach((session) => session.setUseWrapMode(wrap.value));
};

const copyTemplate = async () => {
	try {
		await copyToClipboard(current.value?.template ?? '');
		$q.notify({ position: 'top', message: 'Template copied' });
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'The template could not be copied',
		});
	}
};

const toggleReference = () => {
	referenceOpen.value = !referenceOpen.value;
	localStorage.setItem(REFERENCE_KEY, String(referenceOpen.value));
};

const toggleFullscreen = async () => {
	fullscreen.value = !fullscreen.value;
	await nextTick();
	editor?.resize();
	if (fullscreen.value) {
		editor?.focus();
	} else {
		fullscreenButton.value?.$el.focus();
	}
};

// Esc first closes the find box, or leaves the editor
const leaveFullscreen = (event: KeyboardEvent) => {
	const target = event.target as HTMLElement;
	if (
		!fullscreen.value ||
		target.closest('.ace_search') ||
		target.classList.contains('ace_text-input')
	) {
		return;
	}
	void toggleFullscreen();
};

//----------------------------------------------------
// Saving
//----------------------------------------------------
/**
 * Deletes, adds and updates the endpoints one after another. What was saved
 * becomes the new baseline; edits made meanwhile stay pending.
 */
const save = async () => {
	if (saving.value || changeCount.value === 0 || errorCount.value > 0) {
		return;
	}
	saving.value = true;
	let done = 0;
	let failed = false;

	try {
		for (const key of [...removed.value]) {
			const item = draft.value.find((el) => el.key === key);
			if (item?._id) {
				await towerAxios.delete(`/restConfigurations/${item._id}`);
				saved.value = saved.value.filter((el) => el._id !== item._id);
			}
			draft.value = draft.value.filter((el) => el.key !== key);
			sessions.delete(key);
			keep(key);
			done++;
		}

		const order = [...active.value];
		for (const [sequenceNumber, item] of order.entries()) {
			const snapshot = {
				url: item.url,
				returnType: item.returnType,
				template: item.template,
				sequenceNumber,
			};
			const base = item._id ? savedById.value.get(item._id) : undefined;
			if (!item._id) {
				const response = await towerAxios.post('/restConfigurations', snapshot);
				const id = (response.data as RestConfiguration)._id ?? '';
				item._id = id;
				saved.value = [...saved.value, { ...snapshot, _id: id }];
				done++;
			} else if (
				base &&
				(changedParts(snapshot, base).length > 0 ||
					base.sequenceNumber !== sequenceNumber)
			) {
				const id = item._id;
				await towerAxios.put(`/restConfigurations/${id}`, {
					...snapshot,
					_id: id,
				});
				saved.value = saved.value.map((el) =>
					el._id === id ? { ...snapshot, _id: id } : el,
				);
				done++;
			}
		}
	} catch (e) {
		failed = true;
	}

	saved.value = [...saved.value].sort(
		(a, b) => a.sequenceNumber - b.sequenceNumber,
	);
	touched.value = new Set();
	saving.value = false;

	if (failed) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message:
				done > 0
					? 'Some endpoint changes could not be saved'
					: 'Error saving endpoints',
		});
		return;
	}
	if (!draft.value.some((el) => el.key === currentKey.value)) {
		currentKey.value = draft.value[0]?.key ?? '';
	}
	$q.notify({
		color: 'positive',
		position: 'top',
		message: 'Endpoints saved successfully',
	});
};

//====================================================
// Watch
//====================================================
watch(currentKey, () => void showSession());
watch(
	() => current.value && removed.value.has(current.value.key),
	() => void showSession(),
);

watch(
	() => changeCount.value > 0,
	(changedNow) => {
		if (changedNow) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>
