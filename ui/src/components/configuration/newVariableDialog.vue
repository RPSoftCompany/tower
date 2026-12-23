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
	<!--
		A new variable of a configuration or of constants. Its name is entered
		level by level or whole; either way the name is all that is kept, and
		groups exist only in the names. The page adds the variable to its draft.
	-->
	<q-dialog
		:aria-labelledby="`${id}-title`"
		:maximized="$q.screen.lt.sm"
		:model-value="modelValue"
		no-backdrop-dismiss
		@before-show="reset"
		@hide="closed"
		@update:model-value="emit('update:modelValue', $event)"
	>
		<q-card class="tower-new-variable">
			<form novalidate @submit.prevent="add">
				<q-card-section>
					<h2 :id="`${id}-title`" class="text-h6 tw:m-0">{{ title }}</h2>
				</q-card-section>
				<q-card-section class="tower-new-variable__body">
					<segmented-control
						:model-value="mode"
						:options="modes"
						label="How to enter the name"
						@update:model-value="setMode"
					/>

					<template v-if="mode === 'guided'">
						<q-select
							v-if="separator !== undefined"
							v-model="parentPath"
							:options="shownParents"
							class="tower-mono-input"
							color="secondary"
							dense
							dropdown-icon="sym_o_keyboard_arrow_down"
							emit-value
							fill-input
							hide-bottom-space
							hide-selected
							input-debounce="0"
							label="Parent group"
							map-options
							options-dense
							popup-content-class="tower-new-variable__parents"
							use-input
							@filter="filterParents"
						>
							<template #no-option>
								<q-item>
									<q-item-section>No matching groups</q-item-section>
								</q-item>
							</template>
						</q-select>

						<div
							:aria-labelledby="`${id}-groups`"
							class="tower-new-variable__groups"
							role="group"
						>
							<div :id="`${id}-groups`" class="tower-new-variable__label">
								New nested groups (optional)
							</div>
							<template v-if="naming.separator.value === undefined">
								<p class="tower-new-variable__text">
									No common separator was found in the names. To use groups,
									enter the text between their names. It will group
									{{ subject }}, in this browser; no names change.
								</p>
								<q-input
									v-model="chosenSeparator"
									autocomplete="off"
									class="tower-mono-input"
									color="secondary"
									dense
									hide-bottom-space
									label="Separator"
									spellcheck="false"
								/>
							</template>
							<div
								v-for="(group, index) of separator === undefined ? [] : groups"
								:key="group.key"
								class="tower-new-variable__group"
							>
								<q-input
									v-model="group.text"
									:for="`${id}-group-${index}`"
									:error="!!groupErrors[index]"
									:error-message="groupErrors[index]"
									:label="`Nested group ${index + 1}`"
									autocomplete="off"
									class="tower-mono-input"
									color="secondary"
									dense
									hide-bottom-space
									spellcheck="false"
								/>
								<q-btn
									:aria-label="`Remove nested group ${index + 1}`"
									flat
									icon="sym_o_close"
									padding="sm"
									@click="removeGroup(index)"
								/>
							</div>
							<q-btn
								v-if="separator !== undefined"
								:id="`${id}-add-group`"
								class="tower-btn-secondary"
								flat
								icon="sym_o_add"
								label="Add nested group"
								no-caps
								@click="addGroup"
							/>
						</div>

						<q-input
							v-model="label"
							:aria-describedby="`${id}-preview`"
							:error="!!labelError"
							:error-message="labelError"
							aria-required="true"
							autocomplete="off"
							class="tower-mono-input"
							color="secondary"
							data-autofocus
							dense
							hide-bottom-space
							label="Variable name"
							spellcheck="false"
						/>
						<div :id="`${id}-preview`">
							<div class="tower-new-variable__label">Full variable name</div>
							<output
								class="tower-new-variable__name"
								data-testid="full-name"
								>{{ name }}</output
							>
							<p
								v-if="separator !== undefined"
								class="tower-new-variable__text"
							>
								Groups are separated by “{{ separator }}”{{ separatorOrigin }}
							</p>
						</div>
					</template>

					<template v-else>
						<q-input
							v-model="fullName"
							:error="taken"
							:error-message="TAKEN"
							aria-required="true"
							autocomplete="off"
							class="tower-mono-input"
							color="secondary"
							data-autofocus
							dense
							hide-bottom-space
							label="Full variable name"
							spellcheck="false"
						/>
						<div v-if="fullName !== ''">
							<div :id="`${id}-levels`" class="tower-new-variable__label">
								Place in the tree
							</div>
							<ol
								:aria-labelledby="`${id}-levels`"
								class="tower-new-variable__levels"
							>
								<li
									v-for="(level, index) of levels"
									:key="index"
									:style="{ '--tower-level': Math.min(index, 8) }"
								>
									<span v-if="level.prefix" class="tower-new-variable__muted">{{
										level.prefix
									}}</span><span v-if="level.text">{{ level.text }}</span
									><span v-else class="tower-new-variable__muted">(empty)</span
									><span v-if="level.isNew" class="tower-new-variable__tag"
										>new group</span
									>
								</li>
							</ol>
						</div>
					</template>

					<div class="tower-new-variable__notes" role="status">
						<p v-if="mode === 'full' && !asGuided">
							Guided cannot show this name: a new group in it has no name. The
							full name can be added as it is.
						</p>
						<p v-if="/^\s|\s$/.test(name)">
							The name starts or ends with a space, which is kept.
						</p>
						<p v-if="foundSeparator !== undefined">
							With this name “{{ foundSeparator }}” becomes the common
							separator, and the tree will group the variables by it.
						</p>
					</div>

					<new-variable-value
						v-model:type="type"
						v-model:value="value"
						v-model:value-key="valueKey"
					/>
					<slot />
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" type="button" />
					<q-btn
						:disable="!canAdd"
						class="tw:bg-action"
						flat
						label="Add variable"
						type="submit"
					/>
				</q-card-actions>
			</form>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue';
import { useQuasar } from 'quasar';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import { typeOptions } from 'components/constantVariables/constantVariable';
import { groupsOf } from 'components/treegrid/useVariableTree';
import type { VariableNaming } from 'components/treegrid/useVariableViews';
import NewVariableValue from './newVariableValue.vue';
import { detectVariableSeparator } from './detectVariableSeparator';
import { findSplitPart, joinGuidedName, toGuidedName } from './guidedName';
import type { GuidedName } from './guidedName';
import { parseVariableName } from './parseVariableName';
import { buildVariableHierarchy, getGroupPath } from './variableHierarchy';
import type { NewVariable } from './useVariableCreation';
import type { VariableGroup, VariableGroupId } from './variableHierarchy';

const TAKEN = 'A variable with this name already exists';
const ROOT = { label: 'Root (no group)', value: '' };

const props = defineProps<{
	modelValue: boolean;
	title: string;
	/** What is grouped, such as "this configuration" */
	subject: string;
	naming: VariableNaming;
	/** Names that cannot be used again */
	takenNames: readonly string[];
	/** The group the variable is added to; the user can choose another */
	group?: VariableGroupId | undefined;
}>();

const emit = defineEmits<{
	'update:modelValue': [open: boolean];
	/** The separator is one entered here, which the name needs */
	add: [variable: NewVariable, separator: string | undefined];
	hide: [];
}>();

defineSlots<{
	/** Fields of the page's own, after the value */
	default(): unknown;
}>();

const id = useId();
const $q = useQuasar();

//====================================================
// What was entered
//====================================================
const mode = ref<'guided' | 'full'>('guided');
const parentPath = ref('');
const groups = ref<Array<{ key: number; text: string }>>([]);
const label = ref('');
const fullName = ref('');
const chosenSeparator = ref('');
const type = shallowRef(typeOptions[0] as (typeof typeOptions)[number]);
const value = ref<unknown>('');
const valueKey = ref('');
// Added, and closing: the variable is among the others now
const added = ref(false);

function reset() {
	props.naming.needSeparator();
	mode.value =
		props.group !== undefined || props.naming.view.value === 'tree'
			? 'guided'
			: 'full';
	added.value = false;
	chosenSeparator.value = '';
	const group = [...parents.value.values()].find((el) => el.id === props.group);
	parentPath.value = group ? getGroupPath(group) : '';
	groups.value = [];
	label.value = '';
	fullName.value = '';
	type.value = typeOptions[0] as (typeof typeOptions)[number];
	value.value = '';
	valueKey.value = '';
}

//====================================================
// Groups
//====================================================
const separator = computed(
	() => props.naming.separator.value ?? (chosenSeparator.value || undefined),
);

const separatorOrigin = computed(() =>
	props.naming.separator.value === undefined
		? '.'
		: props.naming.customSeparator.value === undefined
			? ', found in the names.'
			: ', your custom separator.',
);

// Of every variable the user can see, whatever the filter: never of a value
const hierarchy = computed(() =>
	separator.value === props.naming.separator.value
		? props.naming.hierarchy.value
		: buildVariableHierarchy(props.naming.variables.value, separator.value),
);

// A path belongs to one group: names are always split the same way
const parents = computed(
	() =>
		new Map<string, VariableGroup<string>>(
			groupsOf(hierarchy.value.roots).map((group) => [
				getGroupPath(group),
				group,
			]),
		),
);
const parentOptions = computed(() => [
	ROOT,
	...Array.from(parents.value.keys(), (path) => ({ label: path, value: path })),
]);
const needle = ref('');
const shownParents = computed(() => {
	const text = needle.value.toLowerCase();
	return text === ''
		? parentOptions.value
		: parentOptions.value.filter((el) => el.label.toLowerCase().includes(text));
});
const filterParents = (text: string, update: (fn: () => void) => void) =>
	update(() => {
		// The selected path stays in the field; it does not filter the list
		needle.value = text === (parentPath.value || ROOT.label) ? '' : text;
	});

watch(chosenSeparator, () => {
	if (!parents.value.has(parentPath.value)) {
		parentPath.value = '';
	}
});

let nextKey = 0;
const focusOn = async (part: string) => {
	await nextTick();
	document.getElementById(`${id}-${part}`)?.focus();
};
const addGroup = () => {
	groups.value.push({ key: nextKey++, text: '' });
	void focusOn(`group-${groups.value.length - 1}`);
};
const removeGroup = (index: number) => {
	groups.value.splice(index, 1);
	const last = groups.value.length - 1;
	void focusOn(last < 0 ? 'add-group' : `group-${Math.min(index, last)}`);
};

//====================================================
// Name
//====================================================
const guided = computed<GuidedName>(() => ({
	parent: parents.value.get(parentPath.value),
	groups: groups.value.map(({ text }) => text),
	label: label.value,
}));

/** Exactly the name the variable gets. */
const name = computed(() =>
	mode.value === 'guided'
		? joinGuidedName(guided.value, separator.value)
		: fullName.value,
);

// The full name in the fields of Guided. One made there goes back as it was,
// also when it is not finished.
const asGuided = computed(
	() =>
		toGuidedName(fullName.value, hierarchy.value) ??
		(joinGuidedName(guided.value, separator.value) === fullName.value
			? guided.value
			: undefined),
);

const modes = computed(() => [
	{
		label: 'Guided',
		value: 'guided',
		disable: mode.value === 'full' && !asGuided.value,
	},
	{ label: 'Full name', value: 'full' },
]);

function setMode(next: string) {
	if (next === 'full') {
		fullName.value = name.value;
		mode.value = 'full';
	} else if (asGuided.value) {
		const { parent, groups: texts, label: last } = asGuided.value;
		parentPath.value = parent ? getGroupPath(parent) : '';
		groups.value = texts.map((text) => ({ key: nextKey++, text }));
		label.value = last;
		mode.value = 'guided';
	}
}

const taken = computed(
	() => !added.value && props.takenNames.includes(name.value),
);

const split = computed(() => findSplitPart(guided.value, separator.value));
const textOf = (part: string, index: number) =>
	index === 0 ? part : part.slice(separator.value?.length);
const splitText = computed(
	() =>
		`“${separator.value}” would split this name into ${split.value?.levels
			.map(textOf)
			.join(' › ')}. Change it, or use Full name.`,
);
const groupErrors = computed(() =>
	groups.value.map(({ text }, index) =>
		text === ''
			? label.value === ''
				? ''
				: 'Enter a name for this group, or remove it'
			: split.value?.index === index
				? splitText.value
				: '',
	),
);
const labelError = computed(() =>
	split.value?.index === groups.value.length &&
	!groups.value.some(({ text }) => text === '')
		? splitText.value
		: taken.value
			? TAKEN
			: '',
);

const levels = computed(() => {
	const used = separator.value ?? foundSeparator.value;
	const parts = parseVariableName(fullName.value, used);
	let above: VariableGroup<string> | undefined;
	let known = separator.value !== undefined;
	return parts.map((part, index) => {
		const isGroup = index < parts.length - 1;
		above =
			known && isGroup ? hierarchy.value.findGroup(above?.id, part) : above;
		known &&= above !== undefined;
		return {
			prefix: index === 0 ? '' : used,
			text: index === 0 ? part : part.slice(used?.length),
			isNew: isGroup && !known && !added.value,
		};
	});
});

// While the names have no common separator, one more name can give them one
const foundSeparator = computed(() =>
	separator.value === undefined && name.value !== '' && !added.value
		? detectVariableSeparator([
				...props.naming.variables.value.map((el) => el.name),
				name.value,
			])
		: undefined,
);

//====================================================
// Adding
//====================================================
const canAdd = computed(
	() =>
		name.value !== '' &&
		!taken.value &&
		!added.value &&
		(mode.value === 'full' ||
			(label.value !== '' &&
				!split.value &&
				!(separator.value !== undefined && guided.value.groups.includes('')))),
);

function closed() {
	// It may be a password
	value.value = '';
	valueKey.value = '';
	emit('hide');
}

function add() {
	if (!canAdd.value) {
		return;
	}
	const variable = {
		name: name.value,
		type: type.value.value,
		value: value.value,
		valueKey: valueKey.value,
	};
	const needed =
		props.naming.separator.value === undefined &&
		parseVariableName(name.value, separator.value).length > 1
			? separator.value
			: undefined;
	added.value = true;
	emit('add', variable, needed);
	emit('update:modelValue', false);
}
</script>
