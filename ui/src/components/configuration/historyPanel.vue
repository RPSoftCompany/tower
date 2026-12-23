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
	<aside
		:style="{ width: `${width}px` }"
		aria-label="History"
		class="tower-history"
	>
		<!-- Drag, or use the arrow keys, to change the width -->
		<div
			:aria-valuemax="maxWidth()"
			:aria-valuemin="minWidth"
			:aria-valuenow="width"
			aria-label="Width of the history"
			aria-orientation="vertical"
			class="tower-history__resize"
			role="separator"
			tabindex="0"
			@keydown.left.prevent="resizeBy(16)"
			@keydown.right.prevent="resizeBy(-16)"
			@pointerdown="startResize"
		></div>

		<header class="tower-history__header">
			<h2 class="tower-panel__title tw:flex-1">History</h2>
			<q-btn
				aria-label="Close history"
				flat
				icon="sym_o_close"
				padding="xs"
				@click="emit('close')"
			/>
		</header>

		<q-dialog v-model="confirmRestore">
			<q-card class="tw:w-120">
				<q-card-section>
					<div class="text-h6">Restore Version #{{ modelValue + 1 }}?</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-2">
					<div>
						The values of Version #{{ modelValue + 1 }}
						<template v-if="contextLabel">
							of <strong>{{ contextLabel }}</strong></template
						>
						replace the values in the table.
					</div>
					<div v-if="unsaved" class="tw:text-negative">
						Your unsaved changes in the table will be lost.
					</div>
					<div class="tw:text-secondary">
						Nothing is saved until you save. Saving creates Version #{{
							latest + 2
						}}; every earlier version stays in the history.
					</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						flat
						label="Restore version"
						@click="emit('restore')"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<!-- Versions, newest first -->
		<section
			aria-labelledby="tower-history-versions"
			class="tower-history__versions"
		>
			<div class="tower-history__section-title">
				<span id="tower-history-versions">Versions</span>
				<span class="tw:font-normal tw:normal-case tw:tracking-normal"
					>{{ versions.length }}
					{{ versions.length === 1 ? 'version' : 'versions' }}</span
				>
			</div>
			<q-virtual-scroll
				ref="versionList"
				:items="indexesNewestFirst"
				:virtual-scroll-item-size="80"
				aria-label="Versions"
				class="tower-history__list"
				role="listbox"
				@keydown="onVersionKeydown"
				v-slot="{ item: index }"
			>
				<q-item
					:key="index"
					:aria-posinset="latest - index + 1"
					:aria-selected="index === modelValue"
					:aria-setsize="versions.length"
					:class="{ 'tower-history__version--active': index === modelValue }"
					:tabindex="index === modelValue ? 0 : -1"
					clickable
					role="option"
					@click="emit('update:modelValue', index)"
				>
					<q-item-section>
						<q-item-label class="tw:flex tw:items-center tw:gap-1.5">
							<span class="tw:font-medium">Version #{{ index + 1 }}</span>
							<span v-if="index === latest" class="tower-history__tag"
								>Latest</span
							>
							<q-icon
								v-if="versions[index]?.promoted"
								aria-label="Marked for promotion"
								class="filled tw:text-warning"
								name="sym_o_star"
								role="img"
								size="0.875rem"
							/>
						</q-item-label>
						<q-item-label caption>
							{{ describe(versions[index]) || 'Select to load' }}
						</q-item-label>
						<q-item-label
							v-if="versions[index]?.comment"
							class="tower-history__comment"
							lines="2"
						>
							{{ versions[index]?.comment }}
						</q-item-label>
					</q-item-section>
				</q-item>
			</q-virtual-scroll>
		</section>

		<!-- The chosen version compared with the current values -->
		<section
			aria-labelledby="tower-history-comparison"
			class="tower-history__comparison"
		>
			<!-- Compact, so that the changes have the room: the heading with its
			     switch, then the two versions on one line -->
			<div class="tower-history__heading-row">
				<h3 id="tower-history-comparison" class="tower-history__heading">
					Comparison
				</h3>
				<q-toggle
					v-if="selected && !loading && !error"
					v-model="onlyDifferences"
					dense
					label="Only differences"
				/>
			</div>
			<div class="tower-history__sides">
				<span class="tower-history__side">
					<span class="tower-history__side-label">{{
						modelValue === latest ? 'Latest saved' : 'Historical'
					}}</span>
					<span class="tw:font-semibold">Version #{{ modelValue + 1 }}</span>
				</span>
				<q-icon
					aria-label="compared with"
					name="sym_o_arrow_forward"
					role="img"
				/>
				<span class="tower-history__side">
					<span class="tower-history__side-label">Current</span>
					<span class="tw:font-semibold">{{
						unsaved ? 'Current values' : `Version #${latest + 1}`
					}}</span>
				</span>
				<span v-if="unsaved" class="tower-history__side-label tw:basis-full">
					Includes unsaved changes
				</span>
			</div>

			<div v-if="loading" class="tower-history__state" role="status">
				<q-spinner size="1.25rem" />
				<div class="tower-history__state-title">Loading the comparison</div>
				<div>Retrieving Version #{{ modelValue + 1 }}.</div>
			</div>
			<div v-else-if="error" class="tower-history__state" role="alert">
				<q-icon class="tw:text-negative" name="sym_o_error" size="1.25rem" />
				<div class="tower-history__state-title">Comparison unavailable</div>
				<div>Version #{{ modelValue + 1 }} could not be loaded.</div>
				<q-btn
					class="tower-btn-secondary tw:mt-2"
					flat
					icon="sym_o_refresh"
					label="Try again"
					@click="emit('retry')"
				/>
			</div>
			<div v-else-if="!selected" class="tower-history__state">
				<q-icon name="sym_o_history" size="1.25rem" />
				<div class="tower-history__state-title">Select a version</div>
				<div>Select a version above to review its changes.</div>
			</div>
			<template v-else>
				<div class="tower-history__summary">
					<div class="tower-history__counts">
						<span class="tower-history__total">
							{{ changes.differences }}
							{{ changes.differences === 1 ? 'difference' : 'differences' }}
						</span>
						<span :class="{ 'tower-history__count--added': changes.added > 0 }"
							>{{ changes.added }} added</span
						>
						<span
							:class="{ 'tower-history__count--changed': changes.changed > 0 }"
							>{{ changes.changed }} modified</span
						>
						<span
							:class="{ 'tower-history__count--removed': changes.removed > 0 }"
							>{{ changes.removed }} removed</span
						>
						<span v-if="changes.notCompared > 0"
							>{{ changes.notCompared }} password values not compared</span
						>
					</div>
				</div>

				<div
					v-if="changes.differences === 0 && changes.notCompared === 0"
					class="tower-history__state"
				>
					<q-icon
						class="tw:text-positive"
						name="sym_o_check_circle"
						size="1.25rem"
					/>
					<div class="tower-history__state-title">No differences</div>
					<div>This version matches the current values.</div>
				</div>
				<div v-else class="tower-history__changes">
					<div
						v-for="change of visibleChanges"
						:key="change.name"
						:class="{
							'tower-history__change--locatable': change.status !== 'removed',
						}"
						:role="change.status !== 'removed' ? 'button' : undefined"
						:tabindex="change.status !== 'removed' ? 0 : undefined"
						class="tower-history__change"
						@click="change.status !== 'removed' && emit('locate', change.name)"
						@keydown.enter="
							change.status !== 'removed' && emit('locate', change.name)
						"
					>
						<div class="tw:flex tw:items-center tw:gap-2 tw:mb-1">
							<span class="tower-mono fullWordWrap tw:flex-1">{{
								change.name
							}}</span>
							<span
								v-if="change.status !== 'same'"
								:class="`tower-history__status--${change.status}`"
								class="tower-history__status"
								>{{ statusLabel[change.status] }}</span
							>
						</div>
						<div v-if="change.status === 'same'" class="tower-history__line">
							<span aria-hidden="true" class="tower-history__sign"></span
							><span class="tw:flex-1">{{ change.now }}</span>
						</div>
						<div
							v-else-if="change.status === 'unknown'"
							class="tower-history__line"
						>
							<span aria-hidden="true" class="tower-history__sign"></span
							><span class="tw:flex-1">{{ change.now }}</span>
						</div>
						<template v-else>
							<div
								v-if="change.status !== 'added'"
								class="tower-history__line tower-history__line--old"
							>
								<span aria-hidden="true" class="tower-history__sign">−</span>
								<span class="tw:flex-1">{{ change.then }}</span>
								<span class="tower-history__line-tag">Previous</span>
							</div>
							<div
								v-if="change.status !== 'removed'"
								class="tower-history__line tower-history__line--new"
							>
								<span aria-hidden="true" class="tower-history__sign">+</span>
								<span class="tw:flex-1">{{ change.now }}</span>
								<span class="tower-history__line-tag">Current</span>
							</div>
							<div v-else class="tower-history__side-label tw:mt-1">
								Not in the current values
							</div>
						</template>
					</div>
				</div>
			</template>
		</section>

		<!-- Actions on the chosen version, always in view -->
		<footer v-if="canModify && selected" class="tower-history__footer">
			<div class="tw:flex tw:items-center tw:text-xs">
				<span class="tw:font-medium"
					>Selected: Version #{{ modelValue + 1 }}</span
				>
				<span class="tw:ml-auto tw:text-muted">{{
					modelValue === latest ? 'Latest' : 'Earlier version'
				}}</span>
			</div>
			<div class="tower-history__actions tw:flex tw:gap-2">
				<q-btn
					v-if="showPromote"
					:disable="!!selected.promoted"
					:label="
						selected.promoted ? 'Marked for promotion' : 'Mark for promotion'
					"
					class="tower-btn-secondary tw:flex-1"
					flat
					icon="sym_o_star"
					@click="emit('promote')"
				>
					<q-tooltip :delay="400" class="tw:max-w-xs"
						>Promoted versions can be copied to other configurations from their
						"Promotion candidates" list</q-tooltip
					>
				</q-btn>
				<q-btn
					:disable="!restorable"
					aria-label="Restore this version"
					class="tower-btn-secondary tw:flex-1"
					flat
					icon="sym_o_history"
					label="Restore version"
					@click="confirmRestore = true"
				>
				</q-btn>
			</div>
			<div v-if="!restorable" class="tw:text-xs tw:text-muted">
				The current values already match this version.
			</div>
		</footer>
	</aside>
</template>

<script lang="ts" setup>
/**
 * Side panel listing the versions of a configuration (or of constant
 * variables) and comparing the chosen one with the current values.
 */
import { computed, nextTick, ref } from 'vue';
import {
	ConfigurationVariableType,
	valueAsString,
} from 'components/constantVariables/constantVariable';
import { UNREADABLE } from 'components/configuration/passwords';

interface HistoryVariable {
	name: string;
	type: string;
	value?: unknown;
	valueKey?: string | undefined;
	valueState?: string | undefined;
}

interface HistoryVersion {
	effectiveDate?: Date | string | undefined;
	createdBy?:
		{ type?: string; display?: string; username?: string } | undefined;
	comment?: string | undefined;
	promoted?: boolean | undefined;
	variables?: Array<HistoryVariable> | undefined;
}

//====================================================
// Props
//====================================================
const props = withDefaults(
	defineProps<{
		versions: Array<HistoryVersion>;
		modelValue: number;
		currentVariables: Array<HistoryVariable>;
		canModify?: boolean;
		restorable?: boolean;
		showPromote?: boolean;
		loading?: boolean;
		unsaved?: boolean;
		contextLabel?: string;
		error?: boolean;
		// Other fields compared, such as the flags of constant variables
		flags?: Array<{ key: string; label: string }>;
	}>(),
	{
		canModify: false,
		restorable: false,
		showPromote: false,
		loading: false,
		unsaved: false,
		contextLabel: '',
		error: false,
		flags: () => [],
	},
);

//====================================================
// Emits
//====================================================
const emit = defineEmits([
	'update:modelValue',
	'restore',
	'promote',
	'close',
	'retry',
	'locate',
]);

//====================================================
// Data
//====================================================
const onlyDifferences = ref(true);
const confirmRestore = ref(false);

const statusLabel: Record<string, string> = {
	changed: 'Modified',
	added: 'Added',
	removed: 'Removed',
	unknown: 'Not compared',
};

// Width, kept between visits
const minWidth = 320;
const width = ref(Number(localStorage.getItem('tower.history.width')) || 400);
const versionList = ref<{ $el: HTMLElement } | null>(null);

const focusVersion = async (index: number) => {
	const target = Math.max(0, Math.min(latest.value, index));
	emit('update:modelValue', target);
	await nextTick();
	// The virtual list is ordered newest first, while modelValue is the
	// ascending history index. The estimate is corrected by Quasar as rows
	// with comments are measured.
	const list = versionList.value?.$el;
	const position = latest.value - target;
	list?.scrollTo({
		top:
			position === latest.value
				? list.scrollHeight
				: position === 0
					? 0
					: position * 80,
	});
	await nextTick();
	const focusRenderedOption = (attempt = 0) => {
		const option = list?.querySelector<HTMLElement>(
			`[aria-posinset="${position + 1}"]`,
		);
		if (option) {
			option.focus();
			if (document.activeElement === option) return;
		}
		if (attempt < 20) {
			requestAnimationFrame(() => focusRenderedOption(attempt + 1));
		}
	};
	focusRenderedOption();
};

const onVersionKeydown = (event: KeyboardEvent) => {
	let target: number | undefined;
	switch (event.key) {
		case 'ArrowDown':
			target = props.modelValue - 1;
			break;
		case 'ArrowUp':
			target = props.modelValue + 1;
			break;
		case 'Home':
			target = latest.value;
			break;
		case 'End':
			target = 0;
			break;
		default:
			return;
	}
	event.preventDefault();
	void focusVersion(target);
};

//====================================================
// Computed
//====================================================
const indexesNewestFirst = computed(() => {
	return [...props.versions.keys()].reverse();
});

const latest = computed(() => props.versions.length - 1);

const selected = computed(() => {
	const version = props.versions[props.modelValue];
	return version?.variables ? version : null;
});

/**
 * Every variable of the chosen version or of the current values, with how it
 * changed since that version
 */
const changes = computed(() => {
	const then = new Map(
		(selected.value?.variables ?? []).map((el) => [el.name, el]),
	);
	const now = new Map(props.currentVariables.map((el) => [el.name, el]));
	const names = [...new Set([...then.keys(), ...now.keys()])].sort((a, b) =>
		a.localeCompare(b, undefined, { sensitivity: 'base' }),
	);

	let differences = 0;
	let added = 0;
	let changed = 0;
	let removed = 0;
	let notCompared = 0;
	const list = names.map((name) => {
		const before = then.get(name);
		const after = now.get(name);
		let status: 'same' | 'changed' | 'added' | 'removed' | 'unknown' = 'same';

		if (!before) {
			status = 'added';
		} else if (!after) {
			status = 'removed';
		} else if (
			before.type === ConfigurationVariableType.PASSWORD &&
			after.type === ConfigurationVariableType.PASSWORD
		) {
			status = 'unknown';
		} else if (compareKey(before) !== compareKey(after)) {
			status = 'changed';
		}

		if (status === 'added' || status === 'changed' || status === 'removed') {
			differences++;
		}
		if (status === 'added') {
			added++;
		} else if (status === 'changed') {
			changed++;
		} else if (status === 'removed') {
			removed++;
		} else if (status === 'unknown') {
			notCompared++;
		}

		// The type is shown only when it changed
		const withType = !!before && !!after && before.type !== after.type;

		return {
			name,
			status,
			then: before ? display(before, withType) : '',
			now: after ? display(after, withType) : '',
		};
	});

	return { list, differences, added, changed, removed, notCompared };
});

const visibleChanges = computed(() => {
	return onlyDifferences.value
		? changes.value.list.filter((el) => el.status !== 'same')
		: changes.value.list;
});

//====================================================
// Methods
//====================================================
/**
 * Date and author of a version
 */
const describe = (version: HistoryVersion | undefined) => {
	if (!version?.effectiveDate) {
		return '';
	}

	const date = new Date(version.effectiveDate).toLocaleString();
	const by = version.createdBy;
	const author = by ? (by.type === 'ldap' ? by.display : by.username) : '';

	return author ? `${date} · ${author}` : date;
};

/**
 * Type, value and flags of a variable, used to find differences. Password
 * equality is intentionally not inferred from masked values.
 */
const compareKey = (variable: HistoryVariable) => {
	return JSON.stringify([
		variable.type,
		variable.type === ConfigurationVariableType.PASSWORD
			? null
			: valueAsString(variable.value),
		variable.valueKey ?? '',
		...props.flags.map(
			(flag) => !!(variable as unknown as Record<string, unknown>)[flag.key],
		),
	]);
};

/**
 * A variable as text. Passwords are never shown.
 */
const display = (variable: HistoryVariable, withType = false) => {
	let value: string;

	if (variable.type === ConfigurationVariableType.PASSWORD) {
		value =
			variable.valueState === UNREADABLE
				? 'Password (cannot be decrypted)'
				: variable.value !== undefined && variable.value !== null
					? '•••••••• (not saved yet)'
					: '••••••••';
	} else if (variable.type === ConfigurationVariableType.AWS) {
		value = `${valueAsString(variable.value)} : ${variable.valueKey ?? ''}`;
	} else {
		value = valueAsString(variable.value);
	}

	const flags = props.flags
		.filter(
			(flag) => !!(variable as unknown as Record<string, unknown>)[flag.key],
		)
		.map((flag) => flag.label);

	return [
		...(withType ? [variable.type] : []),
		value || '(empty)',
		...flags,
	].join(' · ');
};

/**
 * The widest the panel can be: 60% of the space it shares with the table
 */
const maxWidth = () => {
	const parent = document.querySelector('.tower-history')?.parentElement;
	return Math.max(minWidth, Math.round((parent?.clientWidth ?? 1200) * 0.6));
};

const setWidth = (value: number) => {
	width.value = Math.round(Math.min(maxWidth(), Math.max(minWidth, value)));
	localStorage.setItem('tower.history.width', String(width.value));
};

const resizeBy = (delta: number) => {
	setWidth(width.value + delta);
};

/**
 * Dragging the left edge changes the width
 */
const startResize = (event: PointerEvent) => {
	const startX = event.clientX;
	const startWidth = width.value;
	const move = (e: PointerEvent) => setWidth(startWidth + startX - e.clientX);
	const stop = () => {
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', stop);
		document.body.style.cursor = '';
	};

	document.body.style.cursor = 'col-resize';
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', stop);
};
</script>
